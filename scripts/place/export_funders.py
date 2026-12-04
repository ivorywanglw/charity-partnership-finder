"""Export historical funders per London charity from the GrantNav London regional export.

Static stop-gap for the Place frontend (no D1 import, no Worker API). The end-to-end source is
the app's D1 grant library (scripts/build_grant_library.py, src/lib/server/funders.ts); this
script applies the same row rules so the numbers agree with it.

Run from the repo root:
    uv run --with duckdb --with polars --with pyarrow scripts/place/export_funders.py

Inputs (read only):
    ~/.cache/hd1-place-raw/360giving/london.csv          GrantNav London export (downloaded once)
    ~/.cache/hd1-place-raw/360giving/london.meta.json    row count check, retrieval time, sha256
    ~/.cache/hd1-place-raw/staged/charities/charities.parquet   London charities (CCEW)

Output (written only here): static/place/data/funders/
    index.json                      columns, windows, shard rule, statistics
    by-recipient/00.json .. 99.json GB-CHC-<n> -> rows of the columns below, sharded by n % 100
    funders.json                    funder_id -> funder name
    licences.json                   per-publisher licence URLs (per-award licences retained by publisher)
    provenance.json                 Provenance[]

Row rules (same as build_grant_library.py): organisation recipients only (rows with a Recipient
Individual Id are dropped before anything else and never written), valid ISO award date not after
the observation date, finite positive amount, 3-letter currency, canonical funder/recipient ids,
no self-funding, duplicate grant ids collapsed, grant ids with conflicting key fields excluded.
Then: GBP only, recipient id GB-CHC-<n> with n a London charity in charities.parquet.
"""
from __future__ import annotations

import collections
import csv
import datetime as dt
import hashlib
import json
import math
import re
import sys
import urllib.request
from html.parser import HTMLParser
from pathlib import Path

import duckdb

RAW_ROOT = Path('/Users/lingyiwang/.cache/hd1-place-raw')
STAGED = RAW_ROOT / 'staged'
RAW_DIR = RAW_ROOT / '360giving'
LONDON_CSV = RAW_DIR / 'london.csv'
LONDON_META = RAW_DIR / 'london.meta.json'
CHARITIES = STAGED / 'charities' / 'charities.parquet'

REPO = Path(__file__).resolve().parents[2]
OUT = REPO / 'static' / 'place' / 'data' / 'funders'

SUMMARY_URL = 'https://grantnav.threesixtygiving.org/region/London'
CSV_URL = SUMMARY_URL + '.csv'
USER_AGENT = 'CharityPeerFinder/0.2 (Place static export)'

COLUMNS = ['funder_id', 'grants_5y', 'amount_5y_gbp', 'grants_all', 'amount_all_gbp', 'first_year', 'last_year']
CHC = re.compile(r'^GB-CHC-0*([1-9][0-9]{0,7})$')
MAX_FILE_BYTES = 3 * 1024 * 1024
MAX_UNIT_BYTES = 25 * 1024 * 1024


# ---------------------------------------------------------------- download (once)

class _Text(HTMLParser):
    def __init__(self):
        super().__init__()
        self.parts: list[str] = []

    def handle_data(self, data):
        self.parts.append(data.strip())


def summary_count(html: str) -> int:
    """Total grants on the GrantNav regional summary page (same parser as refresh_funder_data.py)."""
    parser = _Text()
    parser.feed(html)
    matches = re.findall(r'\bTotal grants\s+([0-9][0-9,]*)\b', ' '.join(parser.parts))
    if len(matches) != 1 or int(matches[0].replace(',', '')) < 1:
        raise ValueError('Could not read a unique positive GrantNav row count.')
    return int(matches[0].replace(',', ''))


def _fetch(url: str, destination: Path, max_bytes: int) -> None:
    request = urllib.request.Request(url, headers={'User-Agent': USER_AGENT})
    partial = destination.with_suffix(destination.suffix + '.partial')
    try:
        with urllib.request.urlopen(request, timeout=300) as response, partial.open('wb') as output:
            total = 0
            while chunk := response.read(1024 * 1024):
                total += len(chunk)
                if total > max_bytes:
                    raise ValueError('Download exceeds the configured size limit.')
                output.write(chunk)
            length = response.headers.get('Content-Length')
            if length is not None and total != int(length):
                raise ValueError('Incomplete HTTP download.')
        partial.replace(destination)
    finally:
        partial.unlink(missing_ok=True)


def _csv_rows(path: Path) -> int:
    csv.field_size_limit(10_000_000)
    with path.open(encoding='utf-8-sig', newline='') as source:
        reader = csv.reader(source, strict=True)
        next(reader)
        return sum(1 for _ in reader)


def _sha256(path: Path) -> str:
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def ensure_raw() -> dict:
    """Download the London export once; verify it against the summary row count before and after."""
    if LONDON_CSV.exists() and LONDON_META.exists():
        meta = json.loads(LONDON_META.read_text())
        if _sha256(LONDON_CSV) != meta['sha256']:
            raise ValueError(f'{LONDON_CSV} does not match {LONDON_META}; delete both to re-download.')
        return meta
    if LONDON_CSV.exists():
        raise ValueError(f'{LONDON_CSV} exists without {LONDON_META}; delete it to re-download.')
    RAW_DIR.mkdir(parents=True, exist_ok=True)
    summary = RAW_DIR / 'london.summary.html.tmp'
    try:
        _fetch(SUMMARY_URL, summary, 4 * 1024 * 1024)
        expected = summary_count(summary.read_text())
        retrieved_at = dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat()
        _fetch(CSV_URL, LONDON_CSV, 2 * 1024 * 1024 * 1024)
        _fetch(SUMMARY_URL, summary, 4 * 1024 * 1024)
        if summary_count(summary.read_text()) != expected:
            LONDON_CSV.unlink(missing_ok=True)
            raise ValueError('GrantNav changed during download. Retry with a stable export.')
    finally:
        summary.unlink(missing_ok=True)
    rows = _csv_rows(LONDON_CSV)
    if rows != expected:
        LONDON_CSV.unlink(missing_ok=True)
        raise ValueError(f'Incomplete export: expected {expected}, received {rows} rows.')
    meta = {
        'source_url': CSV_URL,
        'summary_url': SUMMARY_URL,
        'retrieved_at': retrieved_at,
        'expected_rows': expected,
        'downloaded_rows': rows,
        'bytes': LONDON_CSV.stat().st_size,
        'sha256': _sha256(LONDON_CSV),
    }
    LONDON_META.write_text(json.dumps(meta, indent=2) + '\n')
    return meta


# ---------------------------------------------------------------- normalise awards

def london_charity_numbers() -> set[int]:
    con = duckdb.connect()
    con.execute("SET threads=2; SET memory_limit='2GB'")
    rows = con.execute(f"SELECT DISTINCT registered_charity_number FROM read_parquet('{CHARITIES}')").fetchall()
    con.close()
    return {int(r[0]) for r in rows if r[0] is not None}


def clean(text: str) -> str:
    """Drop NULs and collapse whitespace (including non-breaking spaces) in names."""
    return ' '.join(text.replace('\x00', '').split())


def read_awards(observed: str, expected_rows: int):
    """Organisation awards with the grant-library rules. Individual-recipient rows are dropped first."""
    csv.field_size_limit(10_000_000)
    counts = collections.Counter()
    kept: dict[str, tuple | None] = {}  # grant id -> award, or None once a conflict was seen
    with LONDON_CSV.open(encoding='utf-8-sig', newline='') as source:
        for row in csv.DictReader(source, strict=True):
            counts['downloaded_rows'] += 1
            if None in row or any(v is None for v in row.values()):
                raise ValueError('Malformed or truncated CSV row.')
            if row.get('Recipient Individual Id') or not row['Recipient Org:Identifier']:
                counts['not_organisation_recipient'] += 1
                continue
            date = row['Award Date'][:10]
            try:
                dt.date.fromisoformat(date)
                amount = float(row['Amount Awarded'])
                if not math.isfinite(amount) or amount <= 0 or date > observed:
                    raise ValueError()
            except ValueError:
                counts['invalid_nonpositive_or_future_award'] += 1
                continue
            currency = row['Currency']
            if len(currency) != 3 or not currency.isalpha():
                counts['invalid_currency'] += 1
                continue
            recipient = row.get('Recipient Org Canonical Org ID (additional data)') or row['Recipient Org:Identifier']
            funder = row.get('Funding Org Canonical Org ID (additional data)') or row['Funding Org:Identifier']
            identifier = row['Identifier']
            if not identifier or not funder or funder == recipient:
                counts['missing_id_or_self_funding'] += 1
                continue
            licence = row['License'] or row.get('Metadata: Source License URL (additional data)', '')
            if not licence:
                raise ValueError('Missing source licence for ' + identifier)
            funder_name = row.get('Funding Org Canonical Name (additional data)') or row['Funding Org:Name']
            award = (recipient.strip(), funder.strip(), date, amount, currency,
                     clean(funder_name), clean(row['Publisher Name']), licence.strip())
            if identifier in kept:
                previous = kept[identifier]
                if previous is None:
                    counts['additional_conflicting_rows'] += 1
                elif previous[:5] != award[:5]:
                    kept[identifier] = None
                    counts['conflicting_grant_ids_excluded'] += 1
                else:
                    counts['duplicate_rows'] += 1
                continue
            kept[identifier] = award
    if counts['downloaded_rows'] != expected_rows:
        raise ValueError(f"Incomplete export: expected {expected_rows}, received {counts['downloaded_rows']} rows.")
    awards = [a for a in kept.values() if a is not None]
    counts['organisation_awards'] = len(awards)
    return awards, counts


# ---------------------------------------------------------------- aggregate and write

def five_year_window(observed: str) -> tuple[str, str]:
    """[start, end) as in src/lib/server/funders.ts: the five years up to and including `observed`."""
    end = dt.date.fromisoformat(observed) + dt.timedelta(days=1)
    try:
        start = end.replace(year=end.year - 5)
    except ValueError:  # 29 February
        start = end.replace(year=end.year - 5, day=28)
    return start.isoformat(), end.isoformat()


def dump(path: Path, value) -> int:
    path.parent.mkdir(parents=True, exist_ok=True)
    text = json.dumps(value, ensure_ascii=False, separators=(',', ':'), sort_keys=True) + '\n'
    path.write_text(text, encoding='utf-8')
    size = path.stat().st_size
    if size > MAX_FILE_BYTES:
        raise ValueError(f'{path} is {size} bytes, over the 3 MB limit.')
    return size


def main() -> None:
    meta = ensure_raw()
    observed = meta['retrieved_at'][:10]
    start5, end5 = five_year_window(observed)
    london = london_charity_numbers()
    awards, counts = read_awards(observed, meta['expected_rows'])

    pairs: dict[tuple[int, str], list] = {}
    names: dict[str, collections.Counter] = collections.defaultdict(collections.Counter)
    publishers: dict[tuple[str, str], dict] = {}
    for recipient, funder, date, amount, currency, funder_name, publisher, licence in awards:
        if currency != 'GBP':
            counts['excluded_non_gbp'] += 1
            continue
        match = CHC.match(recipient)
        if not match:
            counts['excluded_recipient_not_gb_chc'] += 1
            continue
        number = int(match.group(1))
        if number not in london:
            counts['excluded_gb_chc_not_london_charity'] += 1
            continue
        counts['kept_awards'] += 1
        year = int(date[:4])
        agg = pairs.setdefault((number, funder), [0, 0.0, 0, 0.0, year, year])
        if start5 <= date < end5:
            agg[0] += 1
            agg[1] += amount
            counts['kept_awards_5y'] += 1
        agg[2] += 1
        agg[3] += amount
        agg[4] = min(agg[4], year)
        agg[5] = max(agg[5], year)
        names[funder][funder_name] += 1
        pub = publishers.setdefault((publisher, licence), {'awards': 0, 'funders': set()})
        pub['awards'] += 1
        pub['funders'].add(funder)

    shards: dict[str, dict[str, list]] = {f'{i:02d}': {} for i in range(100)}
    for (number, funder), (g5, a5, ga, aa, first, last) in pairs.items():
        shards[f'{number % 100:02d}'].setdefault(f'GB-CHC-{number}', []).append(
            [funder, g5, round(a5), ga, round(aa), first, last])
    for recipients in shards.values():
        for rows in recipients.values():
            # Most grants in the last five years first, then all years, then funder id.
            rows.sort(key=lambda r: (-r[1], -r[3], r[0]))

    if OUT.exists():
        for old in sorted(OUT.rglob('*.json')):
            old.unlink()
    sizes: dict[str, int] = {}
    for key, recipients in shards.items():
        sizes[f'by-recipient/{key}.json'] = dump(OUT / 'by-recipient' / f'{key}.json',
                                                 {'columns': COLUMNS, 'recipients': recipients})

    funder_names = {f: sorted(c.items(), key=lambda kv: (-kv[1], kv[0]))[0][0] for f, c in names.items()}
    sizes['funders.json'] = dump(OUT / 'funders.json', funder_names)

    licence_rows = sorted(
        [[publisher, licence, p['awards'], sorted(p['funders'])] for (publisher, licence), p in publishers.items()],
        key=lambda r: (r[0], r[1]))
    sizes['licences.json'] = dump(OUT / 'licences.json', {
        'columns': ['publisher', 'licence_url', 'awards', 'funder_ids'], 'rows': licence_rows})

    n_recipients = sum(len(r) for r in shards.values())
    stats = {
        **dict(sorted(counts.items())),
        'london_charities': len(london),
        'recipients': n_recipients,
        'recipients_with_5y_grants': sum(1 for r in shards.values() for rows in r.values() if any(x[1] for x in rows)),
        'funders': len(funder_names),
        'recipient_funder_pairs': len(pairs),
    }
    sizes['index.json'] = dump(OUT / 'index.json', {
        'as_of': observed,
        'columns': COLUMNS,
        'currency': 'GBP',
        'shard': {'key': 'charity number modulo 100, two digits', 'path': 'by-recipient/{key}.json', 'count': 100},
        'source_sha256': meta['sha256'],
        'statistics': stats,
        'windows': {
            '5y': {'start': start5, 'end_exclusive': end5,
                   'label': 'Awards dated in the five years up to the observation date'},
            'all': {'start': None, 'end_exclusive': end5, 'label': 'All award dates in the export'},
        },
    })

    retrieved = meta['retrieved_at']
    provenance = [
        {
            'source_id': 'grantnav-london',
            'title': 'GrantNav London regional export (organisation awards to London charities)',
            'publisher': '360Giving (GrantNav); data published by each funder',
            'source_url': CSV_URL,
            'licence': 'CC BY-SA 4.0 (GrantNav); original publisher licences retained per publisher',
            'licence_url': 'https://creativecommons.org/licenses/by-sa/4.0/',
            'attribution': ('Contains data from GrantNav, a 360Giving application, under CC BY-SA 4.0. '
                            'Original publisher licences are listed per publisher in licences.json. '
                            'This regional export is not complete UK coverage.'),
            'retrieved_at': retrieved,
            'as_of': observed,
            'period': f'All award dates up to {observed}; recent window {start5} to {observed}',
            'resolution': 'organisation (registered charity, GB-CHC id)',
            'method': ('Organisation awards from the GrantNav London export, using the app grant-library rules '
                       '(valid date and positive amount, canonical ids, duplicates collapsed, conflicting grant ids '
                       'excluded). Kept GBP awards to recipients whose canonical id is GB-CHC-<n> with n a '
                       'registered London charity. Counted awards and summed amounts per recipient and funder, '
                       f'for the five years {start5} to {observed} and for all years. Individual recipients are '
                       'never included. Awards whose canonical recipient id is not GB-CHC (for example GB-COH for '
                       'some CIOs) are not matched, as in the app grant library. A zero count with a zero amount '
                       'means no award in that window. Absence means no award in this export, not that the '
                       'charity has no funders.'),
            'evidence_type': 'administrative_count',
        },
        {
            'source_id': 'ccew-london-charities',
            'title': 'Register of charities, London charities (used to select recipients)',
            'publisher': 'Charity Commission for England and Wales',
            'source_url': 'https://register-of-charities.charitycommission.gov.uk/en/register/full-register-download',
            'licence': 'OGL v3.0',
            'licence_url': 'https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/',
            'attribution': ('Contains public sector information licensed under the Open Government Licence v3.0 '
                            '(Charity Commission for England and Wales)'),
            'retrieved_at': '2026-12-04',
            'as_of': '2026-12-04',
            'resolution': 'organisation (registered main charity)',
            'method': ('Registered main charities with a London area of operation or a registered postcode in a '
                       'London borough (staged/charities/charities.parquet).'),
            'evidence_type': 'administrative_count',
        },
    ]
    sizes['provenance.json'] = dump(OUT / 'provenance.json', provenance)

    total = sum(sizes.values())
    if total > MAX_UNIT_BYTES:
        raise ValueError(f'Unit is {total} bytes, over the 25 MB limit.')
    print(json.dumps({'statistics': stats, 'bytes_total': total,
                      'largest_shard_bytes': max(v for k, v in sizes.items() if k.startswith('by-recipient/'))},
                     indent=2), file=sys.stderr)


if __name__ == '__main__':
    main()
