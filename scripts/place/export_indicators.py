"""Export staged London need indicators to static JSON for the Place frontend.

Reads only the cleaned, staged files in ~/.cache/hd1-place-raw/staged/indicators-lsoa and
indicators-other, and writes only static/place/data/indicators/. Run from the repo root:

    uv run --with duckdb --with polars --with pyarrow scripts/place/export_indicators.py

Output (deterministic: sorted keys and rows, compact numbers):

- registry.json            one entry per indicator: label, unit, value type, native resolution,
                           evidence type, direction, theme, period, source provenance id, and the
                           levels it is published at (with the file name for each)
- provenance.json          one Provenance object per source used
- <id>.<level>.json        area code -> [numerator, denominator, value]; null entries and a
                           `suppressed` list where the source suppressed a value
- areas.<level>.json       area code -> [name, borough code], for labels and borough filters
- c21_mainlang_detail.borough.json  Census 2021 TS024 detailed main language by borough

Rules applied:
- Each indicator is published at its native resolution only. A borough level is added as a summary:
  * the publisher's own local-authority figure when the same release has one (TS007, DWP CiLIF,
    IMD File 10 average score), marked `published` or `official_summary`;
  * otherwise, for LSOA indicators with counts, sum of numerators / sum of denominators per
    borough, marked `derived` with the method stated. Rates are never averaged.
- IMD (composite score, rank, decile) is never re-aggregated: LSOA values plus the official
  File 10 local-authority summaries only.
- Missing or suppressed values stay null, never 0. A real 0 in the source stays 0.
"""

from __future__ import annotations

import csv
import json
import math
import re
import shutil
import sys
from collections import defaultdict
from pathlib import Path

import duckdb

STAGED = Path.home() / '.cache' / 'hd1-place-raw' / 'staged'
LSOA_DIR = STAGED / 'indicators-lsoa'
OTHER_DIR = STAGED / 'indicators-other'
REPO = Path(__file__).resolve().parents[2]
OUT = REPO / 'static' / 'place' / 'data' / 'indicators'

RETRIEVED_AT = '2026-12-04'
OGL = 'OGL-UK-3.0'
OGL_URL = 'https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/'
MAX_FILE_BYTES = 3 * 1024 * 1024
MAX_UNIT_BYTES = 25 * 1024 * 1024

LEVEL_FROM_STAGED = {'lsoa': 'lsoa', 'msoa': 'msoa', 'ward': 'ward', 'la': 'borough'}
LEVEL_ORDER = {'lsoa': 0, 'msoa': 1, 'ward': 2, 'borough': 3}

# Staged evidence labels -> the app's EvidenceType. Census 2021 is a survey of every household,
# published as estimates adjusted for non-response, so it maps to survey_estimate; the original
# label is kept as evidence_detail.
EVIDENCE = {
    'census count': 'survey_estimate',
    'composite index': 'composite_index',
    'modelled estimate': 'modelled_estimate',
    'administrative count': 'administrative_count',
}
EVIDENCE_DETAIL = {
    'census count': 'Census 2021 count: a survey of every household, published as estimates '
    'adjusted for non-response, with small counts perturbed',
}

THEMES = [
    ('population_age', 'Population and age'),
    ('health_disability_care', 'Health, disability and care'),
    ('income_poverty', 'Income and poverty'),
    ('housing_homelessness', 'Housing and homelessness'),
    ('work_skills', 'Work and skills'),
    ('language', 'Language'),
    ('transport', 'Transport'),
    ('deprivation_index', 'Deprivation (IMD 2025, composite index)'),
]
THEME_BY_ID = {
    'census21_age_65_plus': 'population_age',
    'census21_bad_health': 'health_disability_care',
    'census21_disabled_limited_a_lot': 'health_disability_care',
    'census21_unpaid_care_20h_plus': 'health_disability_care',
    'census21_hh_no_car': 'transport',
    'census21_hh_social_rented': 'housing_homelessness',
    'census21_unemployed': 'work_skills',
    'census21_no_qualifications': 'work_skills',
    'census21_hh_no_english_main_language': 'language',
    'census21_cannot_speak_english_well': 'language',
    'c21_mainlang_not_english': 'language',
    'fp24_households_fuel_poor': 'income_poverty',
}
THEME_BY_PREFIX = [
    ('imd25_', 'deprivation_index'),
    ('c21_age_', 'population_age'),
    ('c21_pop_', 'population_age'),
    ('dwp_cilif_', 'income_poverty'),
    ('mhclg_', 'housing_homelessness'),
]

# Shown in a short default picker; everything else stays available. IMD keeps a few headline
# measures featured; DWP absolute BHC equals relative BHC for FYE 2025, and the MSOA 65+ share
# repeats the LSOA one, so those are not featured.
NOT_FEATURED = {'dwp_cilif_abs_bhc', 'c21_age_65plus', 'c21_pop_usual_residents'}
FEATURED_IMD = {
    'imd25_imd_score', 'imd25_imd_decile', 'imd25_income_score', 'imd25_employment_score',
    'imd25_idaci_score', 'imd25_idaopi_score', 'imd25_imd_avg_score', 'imd25_imd_rank_avg_score',
}

# Indices with an official File 10 local-authority summary.
IMD_FILE10 = {'imd', 'income', 'employment', 'education', 'health', 'crime', 'barriers', 'living_env', 'idaci', 'idaopi'}

CENSUS_TABLE_TITLES = {
    'TS007A': 'Age by five-year age bands',
    'TS007': 'Age by single year of age',
    'TS024': 'Main language (detailed)',
    'TS025': 'Household language',
    'TS029': 'Proficiency in English',
    'TS037': 'General health',
    'TS038': 'Disability',
    'TS039': 'Provision of unpaid care',
    'TS045': 'Car or van availability',
    'TS054': 'Tenure',
    'TS066': 'Economic activity status',
    'TS067': 'Highest level of qualification',
}

IMD_FLAG_TEXT = {
    'num_approx': 'Numerator and denominator differ from the published score by more than 0.01 '
    '(File 8 numerators are rounded to 5). Use the value, which is the published score.',
    'num_blank': 'Numerator not published in IoD2025 File 8. The value is the published score.',
}


# ----------------------------------------------------------------------------------------------
# helpers


def fail(msg: str) -> None:
    print(f'export_indicators: FAILED: {msg}', file=sys.stderr)
    sys.exit(1)


def num(x):
    """Compact JSON number: None for missing, int when integral, else 7 significant digits."""
    if x is None:
        return None
    f = float(x)
    if math.isnan(f) or math.isinf(f):
        return None
    if f.is_integer() and abs(f) < 2**53:
        return int(f)
    return float(f'{f:.7g}')


def theme_for(ind_id: str) -> str:
    if ind_id in THEME_BY_ID:
        return THEME_BY_ID[ind_id]
    for prefix, theme in THEME_BY_PREFIX:
        if ind_id.startswith(prefix):
            return theme
    fail(f'no theme for {ind_id}')
    return ''


def featured_for(ind_id: str) -> bool:
    if ind_id.startswith('imd25_'):
        return ind_id in FEATURED_IMD
    return ind_id not in NOT_FEATURED


def bool_or_none(s: str | None):
    if s is None:
        return None
    t = s.strip().lower()
    if t == 'true':
        return True
    if t == 'false':
        return False
    return None


def dump(path: Path, obj) -> int:
    text = json.dumps(obj, sort_keys=True, separators=(',', ':'), ensure_ascii=False, allow_nan=False)
    path.write_text(text + '\n', encoding='utf-8')
    size = path.stat().st_size
    if size > MAX_FILE_BYTES:
        fail(f'{path.name} is {size} bytes (limit {MAX_FILE_BYTES})')
    return size


def strip_level_suffix(staged_id: str) -> tuple[str, str]:
    m = re.match(r'^(.*)_(msoa|ward|la)$', staged_id)
    if not m:
        fail(f'indicators-other id without level suffix: {staged_id}')
    return m.group(1), m.group(2)


def census_table(text: str) -> str:
    m = re.search(r'\bTS0\d\dA?\b', text)
    if not m:
        fail(f'no census table in {text!r}')
    return m.group(0)


# ----------------------------------------------------------------------------------------------
# load


def connect():
    con = duckdb.connect()
    con.execute('SET threads=2')
    con.execute("SET memory_limit='2GB'")
    return con


def rows(con, sql: str):
    cur = con.execute(sql)
    cols = [d[0] for d in cur.description]
    return [dict(zip(cols, r)) for r in cur.fetchall()]


def main() -> None:
    for p in [LSOA_DIR / 'lsoa_indicators.parquet', LSOA_DIR / 'indicator_registry.csv',
              LSOA_DIR / 'london_lsoa_index.csv', OTHER_DIR / 'indicators_other_london.parquet',
              OTHER_DIR / 'indicator_registry.csv', OTHER_DIR / 'indicator_registry_detail.csv',
              OTHER_DIR / 'census21_ts024_main_language_la.parquet']:
        if not p.exists():
            fail(f'missing staged input {p}')

    con = connect()
    lsoa_reg = {r['id']: r for r in csv.DictReader((LSOA_DIR / 'indicator_registry.csv').open(encoding='utf-8'))}
    other_reg = {r['id']: r for r in csv.DictReader((OTHER_DIR / 'indicator_registry.csv').open(encoding='utf-8'))}
    other_det = {r['id']: r for r in csv.DictReader((OTHER_DIR / 'indicator_registry_detail.csv').open(encoding='utf-8'))}
    lsoa_index = list(csv.DictReader((LSOA_DIR / 'london_lsoa_index.csv').open(encoding='utf-8')))

    lsoa_rows = rows(con, f"""
        SELECT indicator_id, area_code, area_name, lad_code, numerator, denominator, value, value_type,
               unit, period, source_dataset, source_url, source_published, attribution, evidence_type,
               row_note
        FROM read_parquet('{LSOA_DIR / 'lsoa_indicators.parquet'}')
        ORDER BY indicator_id, area_code""")
    other_rows = rows(con, f"""
        SELECT indicator_id, area_code, area_name, area_level, area_vintage, la_code, numerator,
               denominator, value, value_type, unit, value_basis, denominator_basis, period,
               CAST(period_start AS VARCHAR) AS period_start, CAST(period_end AS VARCHAR) AS period_end,
               flag, flag_meaning, suppressed, evidence_type, source, source_table, source_url,
               source_page_url, attribution, CAST(as_of AS VARCHAR) AS as_of
        FROM read_parquet('{OTHER_DIR / 'indicators_other_london.parquet'}')
        ORDER BY indicator_id, area_code""")
    lang_rows = rows(con, f"""
        SELECT area_code, category_code, category_label, category_group, is_group_subtotal,
               numerator, denominator, value
        FROM read_parquet('{OTHER_DIR / 'census21_ts024_main_language_la.parquet'}')
        ORDER BY area_code, category_code""")

    by_lsoa: dict[str, list[dict]] = defaultdict(list)
    for r in lsoa_rows:
        by_lsoa[r['indicator_id']].append(r)
    by_other: dict[str, list[dict]] = defaultdict(list)
    for r in other_rows:
        by_other[r['indicator_id']].append(r)

    if set(by_lsoa) != set(lsoa_reg):
        fail('LSOA registry and data ids differ')
    missing_other = set(by_other) - set(other_reg)
    if missing_other:
        fail(f'indicators-other data ids missing from registry: {sorted(missing_other)}')

    lsoa_to_lad = {r['area_code']: r['lad_code'] for r in lsoa_index}
    if len(lsoa_to_lad) != 4994:
        fail(f'expected 4994 London LSOAs, got {len(lsoa_to_lad)}')
    boroughs = sorted(set(lsoa_to_lad.values()))
    if len(boroughs) != 33 or not all(re.fullmatch(r'E090000(0[1-9]|[12]\d|3[0-3])', b) for b in boroughs):
        fail('expected the 33 London borough codes E09000001..E09000033')

    # ------------------------------------------------------------------------------------------
    # provenance

    provenance: dict[str, dict] = {}

    def add_prov(pid: str, **fields) -> None:
        base = {
            'source_id': pid,
            'licence': OGL,
            'licence_url': OGL_URL,
            'retrieved_at': RETRIEVED_AT,
        }
        base.update({k: v for k, v in fields.items() if v is not None})
        for key in ('title', 'publisher', 'source_url', 'attribution', 'as_of', 'resolution', 'evidence_type'):
            if not base.get(key):
                fail(f'provenance {pid} missing {key}')
        if pid in provenance and provenance[pid] != base:
            fail(f'conflicting provenance for {pid}')
        provenance[pid] = base

    census_method = (
        'Counts copied from the Nomis bulk table for London areas. value = numerator / denominator, '
        'where the denominator is the table total for the stated population base. Nested '
        'subtotals are never added to their own sub-categories.'
    )
    census_suppression = (
        'none: Census 2021 uses cell key perturbation and targeted record swapping instead of '
        'suppression, so small counts are noisy and categories may not sum exactly to the total'
    )

    def census_prov(table: str, url: str, published: str | None, attribution: str, resolution: str, method_extra: str = ''):
        add_prov(
            f'ons-census21-{table.lower()}',
            title=f'Census 2021 {table}: {CENSUS_TABLE_TITLES[table]}',
            publisher='Office for National Statistics (via Nomis)',
            source_url=url,
            attribution=attribution,
            as_of=published or RETRIEVED_AT,
            period='Census Day, 21 March 2021',
            resolution=resolution,
            method=census_method + (' ' + method_extra if method_extra else '')
            + ('' if published else ' Nomis publishes no metadata file for this table, so as_of is the retrieval date.'),
            evidence_type='survey_estimate',
            suppression=census_suppression,
        )

    # ------------------------------------------------------------------------------------------
    # indicators

    registry: list[dict] = []
    files: dict[str, object] = {}
    areas: dict[str, dict[str, list]] = {lvl: {} for lvl in LEVEL_ORDER}

    for r in lsoa_index:
        areas['lsoa'][r['area_code']] = [r['area_name'], r['lad_code']]

    def level_file(ind_id: str, level: str, basis: str, values: dict, suppressed: list[str],
                   flags: dict[str, str], flag_meanings: dict[str, str]) -> str:
        name = f'{ind_id}.{level}.json'
        files[name] = {
            'id': ind_id,
            'level': level,
            'basis': basis,
            'columns': ['numerator', 'denominator', 'value'],
            'values': values,
            'suppressed': sorted(suppressed),
            'flags': flags,
            'flag_meanings': flag_meanings,
        }
        return name

    def triple(n, d, v):
        t = [num(n), num(d), num(v)]
        return None if t == [None, None, None] else t

    # --- LSOA-native indicators -----------------------------------------------------------------
    derived_checks: list[tuple[str, float]] = []
    lsoa_score_ids_for_summary: dict[str, str] = {}

    for ind_id in sorted(lsoa_reg):
        reg = lsoa_reg[ind_id]
        data = by_lsoa[ind_id]
        if len(data) != 4994 or len({r['area_code'] for r in data}) != 4994:
            fail(f'{ind_id}: expected 4994 unique LSOAs')
        first = data[0]
        is_imd = ind_id.startswith('imd25_')
        is_census = ind_id.startswith('census21_')

        if is_census:
            table = census_table(first['source_dataset'])
            source_id = f'ons-census21-{table.lower()}'
            census_prov(table, first['source_url'], first['source_published'], first['attribution'],
                        'LSOA 2021',
                        'Borough summaries are recomputed as the sum of LSOA numerators divided by '
                        'the sum of LSOA denominators.')
        elif is_imd:
            source_id = 'mhclg-iod2025-lsoa'
            urls = [u.strip() for u in (by_lsoa['imd25_income_score'][0]['source_url'] or '').split(';')]
            if len(urls) != 2:
                fail('expected File 7 and File 8 URLs on the IMD income score')
            add_prov(
                source_id,
                title='English Indices of Deprivation 2025: LSOA scores, ranks and deciles (File 7) '
                'and underlying indicators (File 8)',
                publisher='Ministry of Housing, Communities and Local Government',
                source_url=urls[0],
                attribution=first['attribution'],
                as_of=first['source_published'],
                period='IoD2025 (input data mostly 2021 to 2024; denominators mid-2022)',
                resolution='LSOA 2021',
                method='Scores, ranks and deciles copied from File 7. Ranks and deciles are national '
                '(rank 1 of 33,755 and decile 1 = most deprived). For the income, employment, IDACI '
                'and IDAOPI scores, the numerator is the File 8 domain numerator (rounded to 5)'
                + f' ({urls[1]})'
                + ' and the denominator the File 7 population base; these counts only approximate '
                'the published score, which stays authoritative. IMD is a composite index and is '
                'never re-aggregated to boroughs here: borough figures are the official File 10 summaries.',
                evidence_type='composite_index',
                suppression='none suppressed; File 8 numerators are blank for some LSOAs and stay null',
            )
        elif ind_id.startswith('fp24_'):
            source_id = 'desnz-fuel-poverty-2024'
            add_prov(
                source_id,
                title='Sub-regional fuel poverty in England, 2026 report (2024 data), Table 4 (LSOA)',
                publisher='Department for Energy Security and Net Zero',
                source_url=first['source_url'],
                attribution=first['attribution'],
                as_of=first['source_published'],
                period='2024',
                resolution='LSOA 2021',
                method='Households in fuel poverty (Low Income Low Energy Efficiency) over the number '
                'of households, both modelled. value = numerator / denominator. Borough summaries '
                'are recomputed as the sum of LSOA numerators divided by the sum of LSOA '
                'denominators. DESNZ advises using LSOA estimates only for general patterns and for '
                'very high or low areas, not to rank LSOAs with similar levels or for trends.',
                evidence_type='modelled_estimate',
                suppression='none',
            )
        else:
            fail(f'unknown LSOA indicator family {ind_id}')
            return

        values: dict[str, list | None] = {}
        flags: dict[str, str] = {}
        for r in data:
            values[r['area_code']] = triple(r['numerator'], r['denominator'], r['value'])
            if r['value'] is None:
                fail(f'{ind_id} {r["area_code"]}: null value in LSOA data')
            if r['row_note']:
                flags[r['area_code']] = 'num_blank' if 'blank' in r['row_note'] else 'num_approx'
        flag_meanings = {k: IMD_FLAG_TEXT[k] for k in sorted(set(flags.values()))}
        has_counts = all(r['numerator'] is not None and r['denominator'] is not None for r in data)
        value_type = reg['value_type']
        multiplier = 1 if (value_type == 'proportion' and not is_imd) else None

        levels = [{
            'level': 'lsoa',
            'basis': 'published',
            'file': level_file(ind_id, 'lsoa', 'published', values, [], flags, flag_meanings),
            'source_id': source_id,
            'area_count': len(values),
            'area_vintage': 'LSOA 2021',
        }]

        if not is_imd:
            # Derived borough summary: sum of numerators / sum of denominators. Never an average of rates.
            if not has_counts:
                fail(f'{ind_id}: LSOA indicator without full counts cannot be summarised')
            sums: dict[str, list[int]] = defaultdict(lambda: [0, 0, 0])
            for r in data:
                lad = lsoa_to_lad[r['area_code']]
                if lad != r['lad_code']:
                    fail(f'{ind_id} {r["area_code"]}: LAD mismatch with LSOA index')
                s = sums[lad]
                s[0] += int(r['numerator'])
                s[1] += int(r['denominator'])
                s[2] += 1
            b_values = {}
            b_flags = {}
            for lad in boroughs:
                n, d, c = sums[lad]
                expected = sum(1 for v in lsoa_to_lad.values() if v == lad)
                if c != expected or d <= 0:
                    b_values[lad] = None
                    b_flags[lad] = 'incomplete'
                else:
                    b_values[lad] = triple(n, d, n / d)
            method = (
                'Derived for this tool: for each borough, the sum of its LSOA numerators divided by '
                'the sum of its LSOA denominators (LSOA 2021 to borough exact fit, ONS lookup). '
                'Rates are never averaged.'
            )
            levels.append({
                'level': 'borough',
                'basis': 'derived',
                'file': level_file(ind_id, 'borough', 'derived', b_values, [], b_flags,
                                   {'incomplete': 'Not every LSOA in the borough has counts, so no summary is given.'} if b_flags else {}),
                'source_id': source_id,
                'area_count': len(b_values),
                'area_vintage': 'Local authority (LAD 2021 codes; same in 2024)',
                'method': method,
                'resolution': 'borough (derived from LSOA 2021 counts)',
                'derived_from': 'lsoa',
            })
        elif ind_id.endswith('_score'):
            idx = ind_id[len('imd25_'):-len('_score')]
            if idx in IMD_FILE10:
                lsoa_score_ids_for_summary[ind_id] = f'imd25_{idx}_avg_score_la'

        ind = {
            'id': ind_id,
            'label': reg['label'],
            'unit': reg['unit'],
            'value_type': value_type,
            'multiplier': multiplier,
            'native_resolution': 'lsoa',
            'evidence_type': EVIDENCE[first['evidence_type']],
            'evidence_detail': EVIDENCE_DETAIL.get(first['evidence_type']),
            'higher_is_worse': bool_or_none(reg['higher_is_worse']),
            'theme': theme_for(ind_id),
            'featured': featured_for(ind_id),
            'period': reg['period'],
            'period_note': reg.get('period_note') or None,
            'source_id': source_id,
            'numerator_label': reg['numerator_definition'] or None,
            'denominator_label': reg['denominator_definition'] or None,
            'caveats': reg['caveats'] or None,
            'related': [],
            'levels': levels,
        }
        registry.append(ind)

    # --- indicators-other: native MSOA, ward or LA ----------------------------------------------
    groups: dict[str, dict[str, str]] = defaultdict(dict)
    for staged_id in sorted(by_other):
        base, lvl = strip_level_suffix(staged_id)
        groups[base][LEVEL_FROM_STAGED[lvl]] = staged_id

    existing_ids = {r['id'] for r in registry}
    for base in sorted(groups):
        if base in existing_ids:
            fail(f'id collision: {base}')
        level_ids = groups[base]
        native_levels = sorted(level_ids, key=lambda l: LEVEL_ORDER[l])
        native = native_levels[0]
        staged_native = level_ids[native]
        reg = other_reg[staged_native]
        det = other_det[staged_native]
        first = by_other[staged_native][0]
        source = first['source']

        if base.startswith('c21_'):
            table = first['source_table']
            source_id = f'ons-census21-{table.lower()}'
            resolution = '; '.join(
                {'msoa': 'MSOA 2021', 'borough': 'local authority (LTLA 2021)'}[l] for l in native_levels)
            extra = ''
            if table == 'TS007':
                extra = ('Age shares sum the single-year-of-age columns (never band subtotals) over '
                         "'Age: Total'. Borough figures are the published LTLA table, not a sum of MSOAs.")
            elif table == 'TS024':
                extra = ("Main language not English = Total minus 'English (English or Welsh in Wales)', "
                         'over all usual residents aged 3+. Published at local authority level only.')
            census_prov(table, first['source_url'], first['as_of'], first['attribution'], resolution, extra)
        elif base.startswith('dwp_cilif_'):
            source_id = 'dwp-cilif-fye2025'
            add_prov(
                source_id,
                title='Children in low income families: local area statistics, FYE 2022 to FYE 2025',
                publisher='Department for Work and Pensions',
                source_url=first['source_url'],
                attribution=first['attribution'],
                as_of=first['as_of'],
                period='FYE 2025 (1 April 2024 to 31 March 2025)',
                resolution='Electoral ward (May 2024); local authority (April 2023)',
                method='The numerator is the published count of children under 16 and the value '
                'is the published rate as a fraction. DWP does not publish the denominator, so it is '
                'derived as round(count / rate), the implied ONS mid-2024 population aged 0 to 15. '
                'Borough figures are the published local-authority tables, not a sum of wards. '
                'Figures are provisional, calibrated to the HBAI survey and rounded for disclosure '
                'control. For FYE 2025 the absolute and relative before-housing-costs measures are '
                'identical by construction.',
                evidence_type='modelled_estimate',
                suppression="'[low]' (nil or negligible): count and rate null, marked suppressed. "
                "'[x]' (rate not available): rate null, count kept. 15 City of London wards with "
                'no resident children are not published (absent, not zero).',
            )
        elif base.startswith('mhclg_'):
            source_id = 'mhclg-homelessness-2026q2'
            add_prov(
                source_id,
                title='Statutory homelessness in England: detailed local authority data, April to '
                'June 2026 (provisional), tables A1 and TA1',
                publisher='Ministry of Housing, Communities and Local Government',
                source_url=first['source_url'],
                attribution=first['attribution'],
                as_of=first['as_of'],
                period='April to June 2026 (A1 flows in the quarter); snapshot at 30 June 2026 (TA1 stock)',
                resolution='local authority',
                method="Counts copied from tables A1 and TA1. The denominator is 'Households in "
                "area (thousands)' x 1000. Rates are per 1,000 households: published where MHCLG "
                'publishes them, otherwise numerator / (denominator / 1000). Children in temporary '
                'accommodation and B&B families staying over 6 weeks are counts with no denominator.',
                evidence_type='administrative_count',
                suppression="'[c]' (fewer than 5 households): value null, marked suppressed",
            )
        elif base.startswith('imd25_'):
            source_id = 'mhclg-iod2025-lad'
            add_prov(
                source_id,
                title='English Indices of Deprivation 2025: local authority district summaries '
                '(lower-tier), File 10 v2',
                publisher='Ministry of Housing, Communities and Local Government',
                source_url=first['source_url'],
                attribution=first['attribution'],
                as_of=first['as_of'],
                period='IoD2025',
                resolution='local authority (LAD 2024)',
                method='All values as published in File 10 (the LAD reissue of 2025-11-13 has no '
                'data change). Average rank uses reversed LSOA ranks, so a higher value is more '
                'deprived; rank_* measures rank the 296 LADs with 1 = most deprived. For the '
                'proportion of LSOAs in the most deprived 10%, the numerator and denominator are '
                "derived from File 7 (the LA's decile-1 LSOAs over all its LSOAs). For scale, the "
                'denominator is the File 7 population base, derived and approximate.',
                evidence_type='composite_index',
                suppression='none',
            )
        else:
            fail(f'unknown indicators-other family {base}')
            return

        levels = []
        evidence_types = set()
        for lvl in native_levels:
            sid = level_ids[lvl]
            data = by_other[sid]
            evidence_types.add(data[0]['evidence_type'])
            values = {}
            suppressed = []
            flags = {}
            flag_meanings = {}
            for r in data:
                if r['area_level'] != {'borough': 'la'}.get(lvl, lvl):
                    fail(f'{sid}: unexpected area level {r["area_level"]}')
                values[r['area_code']] = triple(r['numerator'], r['denominator'], r['value'])
                if r['value'] is None and not r['flag']:
                    fail(f'{sid} {r["area_code"]}: null value without a flag')
                if r['flag']:
                    flags[r['area_code']] = r['flag']
                    flag_meanings[r['flag']] = r['flag_meaning']
                if r['suppressed']:
                    suppressed.append(r['area_code'])
                areas[lvl].setdefault(r['area_code'], [r['area_name'], r['la_code']])
            if len(values) != len(data):
                fail(f'{sid}: duplicate area codes')
            level = {
                'level': lvl,
                'basis': 'published',
                'file': level_file(base, lvl, 'published', values, suppressed, flags, flag_meanings),
                'source_id': source_id,
                'area_count': len(values),
                'area_vintage': data[0]['area_vintage'],
                'staged_id': sid,
            }
            if lvl == 'borough' and native != 'borough':
                level['method'] = (
                    f'Official local-authority figure from the same {source.split(":")[0]} release, '
                    f'used as the borough summary instead of re-aggregating {"MSOAs" if native == "msoa" else "wards"}.'
                )
            levels.append(level)
        if len(evidence_types) != 1:
            fail(f'{base}: mixed evidence types {evidence_types}')
        evidence_label = evidence_types.pop()

        value_type = det['value_type']
        multiplier = {'proportion': 1, 'rate_per_1000': 1000}.get(value_type)
        if base.startswith('imd25_') and value_type == 'proportion' and first['numerator'] is None:
            multiplier = None  # IMD extent: published proportion without counts
        caveats = det['notes'] or None
        if base == 'dwp_cilif_abs_bhc':
            caveats = (caveats + ' ' if caveats else '') + (
                'For FYE 2025 this equals the relative before-housing-costs measure by construction.')
        registry.append({
            'id': base,
            'label': reg['label'],
            'unit': reg['unit'],
            'value_type': value_type,
            'multiplier': multiplier,
            'native_resolution': native,
            'evidence_type': EVIDENCE[evidence_label],
            'evidence_detail': EVIDENCE_DETAIL.get(evidence_label),
            'higher_is_worse': bool_or_none(reg['higher_is_worse']),
            'theme': theme_for(base),
            'featured': featured_for(base),
            'period': first['period'],
            'period_note': None,
            'period_start': first['period_start'],
            'period_end': first['period_end'],
            'source_id': source_id,
            'numerator_label': det['numerator_label'] or None,
            'denominator_label': det['denominator_label'] or None,
            'caveats': caveats,
            'related': [],
            'levels': levels,
        })

    # --- IMD: LSOA score -> official File 10 average score as the borough summary ---------------
    by_id = {r['id']: r for r in registry}
    for lsoa_id, staged_la_id in sorted(lsoa_score_ids_for_summary.items()):
        la_id = staged_la_id[:-len('_la')]
        if la_id not in by_id:
            fail(f'missing File 10 summary {la_id} for {lsoa_id}')
        la_level = by_id[la_id]['levels'][0]
        src = files[la_level['file']]
        levels = by_id[lsoa_id]['levels']
        levels.append({
            'level': 'borough',
            'basis': 'official_summary',
            'file': level_file(lsoa_id, 'borough', 'official_summary', src['values'], src['suppressed'],
                               src['flags'], src['flag_meanings']),
            'source_id': 'mhclg-iod2025-lad',
            'area_count': la_level['area_count'],
            'area_vintage': la_level['area_vintage'],
            'staged_id': staged_la_id,
            'label': by_id[la_id]['label'],
            'unit': by_id[la_id]['unit'],
            'method': 'Official IoD2025 File 10 local-authority average score (population-weighted '
            'average of LSOA scores), as published. Not re-aggregated from LSOAs.',
        })

    # --- related links ----------------------------------------------------------------------------
    def link(a: str, b: str) -> None:
        for x, y in ((a, b), (b, a)):
            if x in by_id and y in by_id and y not in by_id[x]['related']:
                by_id[x]['related'].append(y)

    link('census21_age_65_plus', 'c21_age_65plus')
    link('census21_cannot_speak_english_well', 'c21_mainlang_not_english')
    link('census21_hh_no_english_main_language', 'c21_mainlang_not_english')
    link('dwp_cilif_rel_bhc', 'dwp_cilif_abs_bhc')
    link('dwp_cilif_rel_bhc', 'dwp_cilif_rel_ahc')
    for idx in IMD_FILE10:
        family = sorted(i for i in by_id if i.startswith(f'imd25_{idx}_') and by_id[i]['native_resolution'] == 'borough')
        for kind in ('score', 'rank', 'decile'):
            lsoa_id = f'imd25_{idx}_{kind}'
            for la_id in family:
                link(lsoa_id, la_id)
    for r in registry:
        r['related'].sort()

    # --- checks --------------------------------------------------------------------------------
    for r in registry:
        for lvl in r['levels']:
            data = files[lvl['file']]
            for code, t in data['values'].items():
                if t is None:
                    continue
                n, d, v = t
                if r['value_type'] == 'proportion' and v is not None and not (0 <= v <= 1):
                    fail(f'{r["id"]} {lvl["level"]} {code}: proportion {v} outside 0..1')
                if d is not None and d < 0:
                    fail(f'{r["id"]} {code}: negative denominator')
                if r['multiplier'] and v is not None and (n is None or d is None):
                    fail(f'{r["id"]} {lvl["level"]} {code}: rate without numerator and denominator')
        lv = [l['level'] for l in r['levels']]
        if len(lv) != len(set(lv)):
            fail(f'{r["id"]}: duplicate level')
        if r['native_resolution'] != r['levels'][0]['level']:
            fail(f'{r["id"]}: native level must come first')
        if r['id'].startswith('imd25_') and any(l['basis'] == 'derived' for l in r['levels']):
            fail(f'{r["id"]}: IMD must never be re-aggregated')

    # Derived census borough summaries should sit close to the published LTLA figures (perturbation).
    pairs = [('census21_age_65_plus', 'c21_age_65plus')]
    for lsoa_id, la_id in pairs:
        der = files[f'{lsoa_id}.borough.json']['values']
        pub = files[f'{la_id}.borough.json']['values']
        diff = max(abs(der[c][2] - pub[c][2]) for c in boroughs)
        derived_checks.append((f'{lsoa_id} derived borough vs published {la_id}', diff))
        if diff > 0.01:
            fail(f'{lsoa_id}: derived borough summary differs from published by {diff}')

    # --- language detail -------------------------------------------------------------------------
    cats: dict[str, list] = {}
    lang_den: dict[str, int | None] = {}
    lang_num: dict[str, dict[str, object]] = defaultdict(dict)
    for r in lang_rows:
        cats.setdefault(r['category_code'], [r['category_label'], r['category_group'], bool(r['is_group_subtotal'])])
        d = num(r['denominator'])
        if r['area_code'] in lang_den and lang_den[r['area_code']] != d:
            fail(f'language detail: denominator varies within {r["area_code"]}')
        lang_den[r['area_code']] = d
        lang_num[r['area_code']][r['category_code']] = num(r['numerator'])
    cat_codes = sorted(cats)
    if sorted(lang_den) != boroughs:
        fail('language detail must cover the 33 boroughs')
    lang_file = {
        'id': 'c21_mainlang_detail',
        'level': 'borough',
        'basis': 'published',
        'categories': {'columns': ['code', 'label', 'group', 'is_group_subtotal'],
                       'rows': [[c, *cats[c]] for c in cat_codes]},
        'denominators': lang_den,
        'numerators': {a: [lang_num[a].get(c) for c in cat_codes] for a in boroughs},
    }
    files['c21_mainlang_detail.borough.json'] = lang_file
    lang_reg = other_reg.get('c21_mainlang_detail_la', {})
    lang_det = other_det.get('c21_mainlang_detail_la', {})

    # --- write -----------------------------------------------------------------------------------
    if OUT.exists():
        shutil.rmtree(OUT)
    OUT.mkdir(parents=True)

    for lvl in LEVEL_ORDER:
        areas[lvl] = dict(sorted(areas[lvl].items()))
    for code in boroughs:
        if code not in areas['borough']:
            fail(f'borough {code} has no name')

    total = 0
    for name in sorted(files):
        total += dump(OUT / name, files[name])
    for lvl, rows_ in areas.items():
        if rows_:
            total += dump(OUT / f'areas.{lvl}.json', {'level': lvl, 'columns': ['name', 'borough_code'], 'rows': rows_})

    registry.sort(key=lambda r: r['id'])
    for r in registry:
        # higher_is_worse and multiplier keep an explicit null (neutral / not a ratio of counts).
        for k in [k for k, v in r.items() if v is None and k not in ('higher_is_worse', 'multiplier')]:
            del r[k]
    total += dump(OUT / 'registry.json', {
        'version': 1,
        'generated': RETRIEVED_AT,
        'value_columns': ['numerator', 'denominator', 'value'],
        'themes': [{'id': t, 'label': l} for t, l in THEMES],
        'indicators': registry,
        'language_detail': {
            'id': 'c21_mainlang_detail',
            'label': lang_reg.get('label', 'Main language, detailed category'),
            'unit': lang_reg.get('unit', 'proportion (0-1)'),
            'level': 'borough',
            'file': 'c21_mainlang_detail.borough.json',
            'source_id': 'ons-census21-ts024',
            'period': '2021-03-21',
            'denominator_label': lang_det.get('denominator_label') or 'All usual residents aged 3+',
            'note': 'Group subtotals (is_group_subtotal) must not be added to their own sub-categories.',
        },
    })
    total += dump(OUT / 'provenance.json', [provenance[k] for k in sorted(provenance)])

    if total > MAX_UNIT_BYTES:
        fail(f'unit is {total} bytes (limit {MAX_UNIT_BYTES})')

    n_files = len(list(OUT.iterdir()))
    print(f'export_indicators: wrote {n_files} files, {total:,} bytes, {len(registry)} indicators, '
          f'{len(provenance)} sources -> {OUT.relative_to(REPO)}')
    for label, diff in derived_checks:
        print(f'  check: {label}: max abs diff {diff:.5f}')


if __name__ == '__main__':
    main()
