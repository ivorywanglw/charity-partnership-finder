"""Build an immutable, verified funding snapshot; never modifies the live database.

Downloads GrantNav once and checks its row count against the regional summary
before and after. --raw/--expected-rows support an offline rehearsal. Only
normalised organisation awards are archived; raw individual-recipient rows are not.
"""
import argparse
import datetime as dt
import hashlib
from html.parser import HTMLParser
import json
from pathlib import Path
import re
import shutil
import tarfile
import tempfile
import urllib.request

try:
    from .build_grant_library import build
except ImportError:
    from build_grant_library import build

SUMMARY_URL = 'https://grantnav.threesixtygiving.org/region/London'
CSV_URL = SUMMARY_URL + '.csv'


class Text(HTMLParser):
    def __init__(self):
        super().__init__()
        self.parts = []

    def handle_data(self, data):
        self.parts.append(data.strip())


def summary_count(html):
    parser = Text()
    parser.feed(html)
    matches = re.findall(r'\bTotal grants\s+([0-9][0-9,]*)\b', ' '.join(parser.parts))
    if len(matches) != 1 or int(matches[0].replace(',', '')) < 1:
        raise ValueError('Could not read a unique positive GrantNav row count.')
    return int(matches[0].replace(',', ''))


def download(url, destination, max_bytes=1024 * 1024 * 1024):
    request = urllib.request.Request(url, headers={'User-Agent': 'CharityPeerFinder/0.2 (weekly funding snapshot)'})
    partial = destination.with_suffix(destination.suffix + '.partial')
    try:
        with urllib.request.urlopen(request, timeout=180) as response, partial.open('wb') as output:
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


def verify_change(previous, current, allow_large_drop=False):
    if current['observedThrough'] < previous['observedThrough']:
        raise ValueError('A new snapshot cannot predate the previous observation.')
    for key in ('awards', 'funders', 'recipients'):
        if not allow_large_drop and current['statistics'][key] < previous['statistics'][key] * 0.8:
            raise ValueError(f'{key} fell by more than 20%; investigate before allowing a large drop.')


def snapshot(raw, output, observed_date, expected_rows, catalogue, previous=None, allow_large_drop=False):
    if output.exists():
        raise ValueError('Snapshot destination already exists; never overwrite an archived snapshot.')
    output.parent.mkdir(parents=True, exist_ok=True)
    temporary = Path(tempfile.mkdtemp(prefix='.funding-building-', dir=output.parent))
    try:
        meta = build(raw, temporary / 'grant-library.sqlite', observed_date, expected_rows,
                     CSV_URL, temporary / 'grant-library.sql')
        if previous:
            verify_change(previous, meta, allow_large_drop)
        (temporary / 'grant-library-manifest.json').write_text(json.dumps(meta, indent=2) + '\n')
        # Capture reviewed facts without extending dates or including them in DB imports.
        shutil.copyfile(catalogue, temporary / 'opportunities.json')
        files = {}
        for path in sorted(temporary.iterdir()):
            with path.open('rb') as stream:
                files[path.name] = {'sha256': hashlib.file_digest(stream, 'sha256').hexdigest(), 'bytes': path.stat().st_size}
        manifest = {'version': 1, 'observedThrough': observed_date, 'files': files, 'scope': meta['scope']}
        (temporary / 'snapshot.json').write_text(json.dumps(manifest, indent=2) + '\n')
        with tarfile.open(temporary / 'funding-snapshot.tar.gz', 'w:gz') as archive:
            for name in [*files, 'snapshot.json']:
                archive.add(temporary / name, arcname=name, recursive=False)
        (temporary / 'summary.md').write_text(
            f'# Funding snapshot — {observed_date}\n\n'
            f"{meta['statistics']['awards']:,} awards; {meta['statistics']['funders']:,} funders; "
            f"{meta['statistics']['recipients']:,} organisation recipients.\n\n"
            f'Source: {CSV_URL}\n\n'
            'The archive contains normalised SQLite, import SQL, reviewed programmes and checksums. '
            'It is an observation snapshot, not proof these records were known on their award dates. '
            'Publication of this archive does not prove the live import succeeded; see the workflow result.\n\n'
            + meta['attribution'] + '\n'
        )
        temporary.replace(output)
        return meta
    except Exception:
        shutil.rmtree(temporary)
        raise


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--raw', type=Path)
    parser.add_argument('--expected-rows', type=int)
    parser.add_argument('--observed-date', default=dt.datetime.now(dt.timezone.utc).date().isoformat())
    parser.add_argument('--catalogue', type=Path, default=Path('src/lib/data/opportunities.json'))
    parser.add_argument('--previous', type=Path, default=Path('src/lib/data/grant-library-manifest.json'))
    parser.add_argument('--allow-large-drop', action='store_true')
    args = parser.parse_args()
    if args.raw and (args.expected_rows is None or args.expected_rows < 1):
        parser.error('--raw requires a positive --expected-rows from the source summary.')
    with tempfile.TemporaryDirectory(prefix='funding-download-') as directory:
        directory = Path(directory)
        raw = args.raw
        count = args.expected_rows
        if raw is None:
            summary = directory / 'summary.html'
            download(SUMMARY_URL, summary, 4 * 1024 * 1024)
            count = summary_count(summary.read_text())
            raw = directory / 'london.csv'
            download(CSV_URL, raw)
            download(SUMMARY_URL, summary, 4 * 1024 * 1024)
            if summary_count(summary.read_text()) != count:
                raise ValueError('GrantNav changed during download. Retry with a stable export.')
        previous = json.loads(args.previous.read_text()) if args.previous.exists() else None
        result = snapshot(raw, args.output, args.observed_date, count, args.catalogue, previous, args.allow_large_drop)
        print(json.dumps(result['statistics'], indent=2))


if __name__ == '__main__':
    main()
