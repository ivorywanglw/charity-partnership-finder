"""Export staged London charities to compact static JSON for the Place frontend.

Reads only /Users/lingyiwang/.cache/hd1-place-raw/staged/charities (see STAGED.md there) and writes only
static/place/data/charities/. Output is deterministic: rows and keys are sorted, coordinates are rounded
to 5 decimals and JSON is written without whitespace.

Run from the repo root:
    uv run --with duckdb --with polars --with pyarrow scripts/place/export_charities.py

Files written:
    index.json                 borough shard list (counts, bounding boxes) and the shared row columns
    by-borough/<E09>.json      charities whose registered address is in that borough
                               columns [number, name, income, lat, lng, national_flag]
    profiles/<00-99>.json      number -> profile, sharded by the last two digits of the charity number
    provision.json             borough x UK-CAT top-level category counts, with per-borough denominators
    provenance.json            Provenance objects for every source used

Publishing rules applied: no trustee names or IDs (shared-trustee counts only), no addresses, postcodes,
phones, emails or websites. Missing values stay null, never 0.
"""

from __future__ import annotations

import json
import shutil
from pathlib import Path

import duckdb

STAGED = Path('/Users/lingyiwang/.cache/hd1-place-raw/staged/charities')
REPO = Path(__file__).resolve().parents[2]
OUT = REPO / 'static' / 'place' / 'data' / 'charities'

AS_OF = '2026-12-04'
RETRIEVED = '2026-12-04'
MAX_FILE_BYTES = 3_000_000
MAX_UNIT_BYTES = 25_000_000
PROFILE_SHARDS = 100

ROW_COLUMNS = ['number', 'name', 'income', 'lat', 'lng', 'national_flag']

OGL = 'OGL-UK-3.0'
OGL_URL = 'https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/'
CC_BY = 'CC-BY-4.0'
CC_BY_URL = 'https://creativecommons.org/licenses/by/4.0/'
CC_ATTR = ('Contains public sector information licensed under the Open Government Licence v3.0 '
           '(Charity Commission for England and Wales)')
CC_URL = 'https://ccewuksprdoneregsadata1.blob.core.windows.net/data/txt/publicextract.{}.zip'
PC_ATTR = ('Contains OS data © Crown copyright and database right; Contains Royal Mail data © Royal Mail '
           'copyright and database right; Source: Office for National Statistics licensed under the Open '
           'Government Licence v3.0')
UKCAT_URL = ('https://github.com/charity-classification/ukcat/blob/ab48ff3a222c06cf93304caff35ad9ba9c9dfab9/'
             'data/charities_active-ukcat.csv')
UKCAT_ATTR = 'UK Charity Activity Tags (UK-CAT), charity-classification/ukcat, CC BY 4.0'


def q(con: duckdb.DuckDBPyConnection, sql: str) -> list[tuple]:
    return con.execute(sql).fetchall()


def coord(v):
    if v is None:
        return None
    r = round(float(v), 5)
    return 0.0 if r == 0 else r


def money(v):
    if v is None:
        return None
    f = float(v)
    return int(f) if f == int(f) else round(f, 2)


def flag(v):
    return None if v is None else bool(v)


def dump(path: Path, obj) -> int:
    path.parent.mkdir(parents=True, exist_ok=True)
    text = json.dumps(obj, ensure_ascii=False, separators=(',', ':'), sort_keys=True, allow_nan=False) + '\n'
    data = text.encode('utf-8')
    assert len(data) < MAX_FILE_BYTES, f'{path} is {len(data)} bytes (limit {MAX_FILE_BYTES})'
    path.write_bytes(data)
    return len(data)


def main() -> None:
    con = duckdb.connect()
    con.execute("SET threads=2; SET memory_limit='2GB'")
    for name in ['charities', 'area_of_operation', 'ukcat', 'shared_trustees', 'borough_summary']:
        con.execute(f"CREATE VIEW {name} AS SELECT * FROM read_parquet('{STAGED / (name + '.parquet')}')")

    boroughs = q(con, 'SELECT lad_code, lad_name FROM borough_summary ORDER BY lad_code')
    assert len(boroughs) == 33 and all(c.startswith('E09') for c, _ in boroughs)
    borough_codes = [c for c, _ in boroughs]

    # Every query below selects named columns only. This guard also fails loudly if the staged schema
    # ever gains trustee identity or contact columns (the fan-out *_per_shared_trustee_id counts are fine).
    for t in ['charities', 'shared_trustees', 'ukcat', 'area_of_operation']:
        cols = [r[0].lower() for r in q(con, f'DESCRIBE {t}')]
        bad = [c for c in cols if c in ('trustee_id', 'trustee_name') or 'email' in c or 'phone' in c]
        assert not bad, f'{t} has personal columns {bad}'

    if OUT.exists():
        shutil.rmtree(OUT)
    OUT.mkdir(parents=True)
    sizes: dict[str, int] = {}

    # ---------------- charities (one row per London charity) ----------------
    charities = q(con, """
        SELECT registered_charity_number, charity_name, latest_income,
               registered_postcode_lat, registered_postcode_lon,
               CASE WHEN registered_lad_code LIKE 'E09%' THEN registered_lad_code END AS registered_borough,
               operates_national, operates_throughout_london
        FROM charities ORDER BY registered_charity_number
    """)
    n_charities = len(charities)
    assert n_charities == len({r[0] for r in charities})

    # ---------------- by-borough shards (registered address) ----------------
    by_borough: dict[str, list[list]] = {c: [] for c in borough_codes}
    for num, name, income, lat, lng, borough, national, _tl in charities:
        if borough is None:
            continue
        assert borough in by_borough, borough
        by_borough[borough].append([int(num), name, money(income), coord(lat), coord(lng), flag(national)])

    index_rows = []
    for code, bname in boroughs:
        rows = by_borough[code]  # already sorted by charity number
        pts = [(r[3], r[4]) for r in rows if r[3] is not None and r[4] is not None]
        bbox = None
        if pts:
            bbox = [min(p[0] for p in pts), min(p[1] for p in pts), max(p[0] for p in pts), max(p[1] for p in pts)]
        rel = f'by-borough/{code}.json'
        sizes[rel] = dump(OUT / rel, {'borough': code, 'columns': ROW_COLUMNS, 'rows': rows})
        index_rows.append([code, bname, len(rows), len(pts), bbox])

    n_registered_in_london = sum(r[2] for r in index_rows)

    # ---------------- profiles ----------------
    areas: dict[int, list[str]] = {}
    for num, lad in q(con, 'SELECT DISTINCT registered_charity_number, lad_code FROM area_of_operation ORDER BY 1, 2'):
        areas.setdefault(int(num), []).append(lad)

    tags: dict[int, list[list[str]]] = {}
    for num, code, tag in q(con, """
        SELECT DISTINCT registered_charity_number, ukcat_code, ukcat_tag FROM ukcat ORDER BY 1, 2
    """):
        tags.setdefault(int(num), []).append([code, tag])

    links: dict[int, list[list]] = {}

    def add_link(a: int, b: int, count: int, method: str) -> None:
        links.setdefault(a, []).append([b, count, method])
        links.setdefault(b, []).append([a, count, method])

    for a, b, by_id, by_name in q(con, """
        SELECT charity_number_a, charity_number_b, shared_trustees_by_id,
               shared_trustees_name_only_lower_confidence
        FROM shared_trustees ORDER BY 1, 2
    """):
        assert a < b
        if by_id and by_id > 0:
            add_link(int(a), int(b), int(by_id), 'trustee_id')
        if by_name and by_name > 0:
            add_link(int(a), int(b), int(by_name), 'name_match')
    method_rank = {'trustee_id': 0, 'name_match': 1}
    for v in links.values():
        v.sort(key=lambda r: (method_rank[r[2]], -r[1], r[0]))

    shards: list[dict[str, dict]] = [{} for _ in range(PROFILE_SHARDS)]
    for num, name, income, lat, lng, borough, national, tl in charities:
        n = int(num)
        shards[n % PROFILE_SHARDS][str(n)] = {
            'name': name,
            'income': money(income),
            'registered_borough': borough,
            'lat': coord(lat),
            'lng': coord(lng),
            'areas': areas.get(n, []),
            'throughout_london': flag(tl),
            'national': flag(national),
            'ukcat': tags.get(n, []),
            'shared_trustees': links.get(n, []),
        }
    for i, shard in enumerate(shards):
        rel = f'profiles/{i:02d}.json'
        sizes[rel] = dump(OUT / rel, shard)

    # ---------------- provision (borough x UK-CAT top-level category) ----------------
    con.execute(f"""
        CREATE TEMP TABLE boro AS SELECT * FROM (VALUES {', '.join(f"('{c}')" for c in borough_codes)}) t(b);
        CREATE TEMP TABLE ch AS
            SELECT registered_charity_number AS n,
                   coalesce(operates_national, false) AS nat,
                   coalesce(operates_throughout_london, false) AS tl
            FROM charities;
        CREATE TEMP TABLE listed AS SELECT DISTINCT registered_charity_number AS n, lad_code AS b FROM area_of_operation;
        -- local: explicitly lists the borough, not national, not Throughout London
        CREATE TEMP TABLE loc AS SELECT l.b, l.n FROM listed l JOIN ch USING (n) WHERE NOT ch.nat AND NOT ch.tl;
        -- wide: explicit listing, or Throughout London, or national (England / England and Wales)
        CREATE TEMP TABLE wide AS
            SELECT b, n FROM listed
            UNION
            SELECT boro.b, ch.n FROM boro CROSS JOIN ch WHERE ch.nat OR ch.tl;
        CREATE TEMP TABLE cat AS SELECT DISTINCT registered_charity_number AS n, left(ukcat_code, 2) AS c FROM ukcat;
    """)
    categories = q(con, """
        SELECT left(ukcat_code, 2) AS c, min(ukcat_category) AS name, count(DISTINCT registered_charity_number)
        FROM ukcat GROUP BY 1 ORDER BY 1
    """)
    names_per_cat = q(con, 'SELECT left(ukcat_code, 2), count(DISTINCT ukcat_category) FROM ukcat GROUP BY 1')
    assert all(k == 1 for _, k in names_per_cat), names_per_cat
    cat_codes = [c for c, _, _ in categories]

    counts = q(con, """
        WITH l AS (SELECT b, c, count(*) AS k FROM loc JOIN cat USING (n) GROUP BY ALL),
             w AS (SELECT b, c, count(*) AS k FROM wide JOIN cat USING (n) GROUP BY ALL),
             grid AS (SELECT boro.b, cc.c FROM boro CROSS JOIN (SELECT DISTINCT c FROM cat) cc)
        SELECT grid.b, grid.c, coalesce(l.k, 0), coalesce(w.k, 0)
        FROM grid LEFT JOIN l USING (b, c) LEFT JOIN w USING (b, c)
        ORDER BY 1, 2
    """)
    assert len(counts) == len(borough_codes) * len(cat_codes)
    totals = q(con, """
        SELECT boro.b,
               (SELECT count(*) FROM loc WHERE loc.b = boro.b),
               (SELECT count(*) FROM wide WHERE wide.b = boro.b),
               (SELECT count(*) FROM loc WHERE loc.b = boro.b AND n NOT IN (SELECT n FROM cat)),
               (SELECT count(*) FROM wide WHERE wide.b = boro.b AND n NOT IN (SELECT n FROM cat))
        FROM boro ORDER BY 1
    """)
    n_national = q(con, 'SELECT count(*) FROM ch WHERE nat')[0][0]
    # Cross-check against the staged borough summary.
    summary = {r[0]: r[1:] for r in q(con, """
        SELECT lad_code, n_operating_in_listed_excl_national, n_operating_in_incl_london_wide_excl_national
        FROM borough_summary
    """)}
    listed_tl = dict(q(con, """
        SELECT b, count(*) FROM listed JOIN ch USING (n) WHERE ch.tl AND NOT ch.nat GROUP BY 1
    """))
    for b, local_total, all_total, _, _ in totals:
        listed_excl_nat, incl_wide_excl_nat = summary[b]
        assert local_total + listed_tl.get(b, 0) == listed_excl_nat, (b, local_total, listed_excl_nat)
        assert all_total == incl_wide_excl_nat + n_national, (b, all_total, incl_wide_excl_nat, n_national)

    provision = {
        'as_of': AS_OF,
        'definitions': {
            'local': ('Charities whose self-declared area of operation lists this borough, excluding national '
                      'charities and charities that operate Throughout London.'),
            'all': ('Charities that list this borough, operate Throughout London, or are national (Throughout '
                    'England, or England and Wales). National charities are included only when linked to London '
                    'by a registered address or a London area of operation, so the same national and '
                    'London-wide count is added to every borough.'),
            'category': ('UK-CAT top-level category (two-letter code). A charity can have several categories, so '
                         'category counts do not sum to the borough total.'),
            'local_total': 'Denominator: all local charities in the borough, tagged or not.',
            'all_total': 'Denominator: all charities in the "all" definition for the borough, tagged or not.',
        },
        'columns': ['borough', 'category', 'local', 'all'],
        'rows': [[b, c, int(lk), int(wk)] for b, c, lk, wk in counts],
        'totals': {
            'columns': ['borough', 'local_total', 'all_total', 'local_untagged', 'all_untagged'],
            'rows': [[b, int(a), int(w), int(au), int(wu)] for b, a, w, au, wu in totals],
        },
        'categories': {
            'columns': ['code', 'name', 'charities'],
            'rows': [[c, name, int(k)] for c, name, k in categories],
        },
    }
    sizes['provision.json'] = dump(OUT / 'provision.json', provision)

    # ---------------- index ----------------
    index = {
        'as_of': AS_OF,
        'columns': ROW_COLUMNS,
        'coordinates': 'registered_address_postcode_centroid',
        'boroughs': {'columns': ['code', 'name', 'charities', 'geocoded', 'bbox'], 'rows': index_rows},
        'profile_shards': PROFILE_SHARDS,
        'totals': {
            'london_charities': n_charities,
            'registered_in_london_borough': n_registered_in_london,
            'not_registered_in_london_borough': n_charities - n_registered_in_london,
        },
    }
    sizes['index.json'] = dump(OUT / 'index.json', index)

    # ---------------- provenance ----------------
    cc_publisher = 'Charity Commission for England and Wales'
    provenance = [
        {
            'source_id': 'ccew-register-2026-12-04',
            'title': 'Register of charities (full extract): charity details, latest income and area of operation',
            'publisher': cc_publisher,
            'source_url': CC_URL.format('charity'),
            'licence': OGL,
            'licence_url': OGL_URL,
            'attribution': CC_ATTR,
            'retrieved_at': RETRIEVED,
            'as_of': AS_OF,
            'period': 'Register snapshot of 4 December 2026; income is from each charity\'s latest reported '
                      'financial year',
            'resolution': 'charity',
            'method': (f'Registered main charities (not removed, not linked subsidiaries) linked to London by a '
                       f'London area of operation or a registered postcode in a London borough ({n_charities:,}). '
                       'Area of operation (publicextract.charity_area_of_operation) is self-declared by the '
                       'charity and not verified. national_flag / national = area of operation includes '
                       'Throughout England And Wales or Throughout England; null when no area is listed. '
                       'Income null means not reported; it is never filled with 0.'),
            'evidence_type': 'directory_listing',
        },
        {
            'source_id': 'ccew-registered-address-postcodes-io-2026-12-04',
            'title': 'Charity registered address: postcode centroid and borough',
            'publisher': f'{cc_publisher}; postcodes.io (ONS Postcode Directory)',
            'source_url': 'https://api.postcodes.io/postcodes',
            'licence': OGL,
            'licence_url': OGL_URL,
            'attribution': f'{CC_ATTR}. {PC_ATTR}.',
            'retrieved_at': RETRIEVED,
            'as_of': AS_OF,
            'resolution': 'postcode centroid',
            'method': ('lat/lng are the centroid of the charity\'s registered (contact) postcode from the '
                       'postcodes.io bulk lookup, not the charity\'s premises. Terminated postcodes use their last '
                       'centroid, assigned to a borough by point-in-polygon on ONS LAD December 2021 boundaries. '
                       'The registered address is the Charity Commission contact address: often a head office, '
                       'trustee or accountant address and never a service location. City of London and '
                       'Westminster are inflated by head offices. null when the postcode is missing, invalid or '
                       'unresolved. The by-borough shards use the borough of this address.'),
            'evidence_type': 'registered_address',
        },
        {
            'source_id': 'ukcat-ab48ff3a',
            'title': 'UK Charity Activity Tags (UK-CAT)',
            'publisher': 'UK Charity Activity Tags project (charity-classification/ukcat)',
            'source_url': UKCAT_URL,
            'licence': CC_BY,
            'licence_url': CC_BY_URL,
            'attribution': UKCAT_ATTR,
            'retrieved_at': RETRIEVED,
            'as_of': AS_OF,
            'period': 'UK-CAT data at commit ab48ff3a',
            'resolution': 'charity',
            'method': ('Modelled tags from regex rules on the charity name and activities text; not an '
                       'administrative classification. Level-3 tags come with their parents. The top-level '
                       'category is the two-letter code prefix. Charities with no tag have an empty list.'),
            'evidence_type': 'modelled_estimate',
        },
        {
            'source_id': 'ccew-shared-trustees-by-id-2026-12-04',
            'title': 'Shared trustees between London charities, matched by trustee ID',
            'publisher': cc_publisher,
            'source_url': CC_URL.format('charity_trustee'),
            'licence': OGL,
            'licence_url': OGL_URL,
            'attribution': CC_ATTR,
            'retrieved_at': RETRIEVED,
            'as_of': AS_OF,
            'resolution': 'charity pair',
            'method': ('Number of Charity Commission trustee IDs on the boards of both charities, using only '
                       'trustees of London charities (method "trustee_id", high confidence). Counts only: no '
                       'trustee names or IDs are published. A serial or corporate trustee can link many '
                       'charities.'),
            'evidence_type': 'administrative_count',
        },
        {
            'source_id': 'ccew-shared-trustees-name-match-2026-12-04',
            'title': 'Shared trustees between London charities, matched by name (lower confidence)',
            'publisher': cc_publisher,
            'source_url': CC_URL.format('charity_trustee'),
            'licence': OGL,
            'licence_url': OGL_URL,
            'attribution': CC_ATTR,
            'retrieved_at': RETRIEVED,
            'as_of': AS_OF,
            'resolution': 'charity pair',
            'method': ('Number of distinct normalised trustee names (accents folded, lower case, punctuation, '
                       'titles and post-nominals removed, at least 2 tokens, same person/organisation type) shared '
                       'by the two charities under different trustee IDs and not already matched by ID (method '
                       '"name_match"). Names on more than 25 London charities are skipped. Lower confidence: it '
                       'can link different people who share a name. Counts only: no trustee names are published.'),
            'evidence_type': 'modelled_estimate',
        },
        {
            'source_id': 'place-charities-provision-2026-12-04',
            'title': 'London charities declaring each borough, by UK-CAT category',
            'publisher': f'Derived from the {cc_publisher} register and UK-CAT',
            'source_url': CC_URL.format('charity_area_of_operation'),
            'licence': f'{OGL}; {CC_BY}',
            'licence_url': OGL_URL,
            'attribution': f'{CC_ATTR}. {UKCAT_ATTR}.',
            'retrieved_at': RETRIEVED,
            'as_of': AS_OF,
            'resolution': 'borough',
            'method': ('Counts of distinct charities per borough and UK-CAT top-level category. "local": the '
                       'self-declared area of operation lists the borough, excluding national and Throughout '
                       'London charities. "all": lists the borough, or operates Throughout London, or is national; '
                       'national charities count only when London-linked. Each row ships the borough denominators '
                       '(local_total, all_total), which include charities with no UK-CAT tag. Areas of operation '
                       'are not verified and categories are modelled.'),
            'evidence_type': 'administrative_count',
        },
    ]
    sizes['provenance.json'] = dump(OUT / 'provenance.json', provenance)

    total = sum(sizes.values())
    assert total < MAX_UNIT_BYTES, f'unit is {total} bytes (limit {MAX_UNIT_BYTES})'
    biggest = max(sizes.items(), key=lambda kv: kv[1])
    print(f'charities: {n_charities:,}; registered in a London borough: {n_registered_in_london:,}')
    print(f'files: {len(sizes)}; total {total:,} bytes; largest {biggest[0]} {biggest[1]:,} bytes')
    for rel in ['index.json', 'provision.json', 'provenance.json']:
        print(f'  {rel}: {sizes[rel]:,}')
    bb = sum(v for k, v in sizes.items() if k.startswith('by-borough/'))
    pr = sum(v for k, v in sizes.items() if k.startswith('profiles/'))
    print(f'  by-borough/*: {bb:,}; profiles/*: {pr:,}')


if __name__ == '__main__':
    main()
