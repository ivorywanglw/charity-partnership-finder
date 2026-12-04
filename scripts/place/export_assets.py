"""Export London community assets as static JSON for the Place frontend.

Reads only the cleaned staging outputs in ~/.cache/hd1-place-raw/staged and writes only
static/place/data/assets/:

- <E09 code>.json   one shard per borough: {"columns": [...], "rows": [[...], ...]}
- summary.json      borough x asset type counts, shard bounding boxes, source mapping
- provenance.json   one Provenance object per source used

Run from the repo root:

    uv run --with duckdb --with polars --with pyarrow scripts/place/export_assets.py

Harmonisation rules (also written into provenance.json `method`):

1. Authoritative registers own their types: GIAS (school), NHS ODS (gp_practice, pharmacy,
   dentist), CQC (care_home; also hospital_clinic sites), Active Places (sports_facility),
   NaPTAN (transport_stop).
2. Overture and OSM rows of a register-owned type are dropped when they duplicate a register
   record: within 50 m with a similar name, the same name within 250 m (register points can be
   postcode centroids), or a shared register ID (OSM ref:edubase = GIAS URN). For types where
   a register is the source of truth (everything except hospital_clinic), the Overture/OSM rows
   that are left are dropped too: they are mostly agencies, tutors, offices and private
   businesses that the registers deliberately exclude.
3. For the other types, Overture and OSM are merged: same type within 30 m and a similar name
   becomes one row that keeps both source ids (`osm:...|ovt:...`, source `osm+overture`).
   Overture-only libraries, community centres, parks and hospitals/clinics must have a name that
   fits the type (Overture files corporate libraries, retail parks and beauty clinics there).
4. 'other' keeps only named rows in a short list of useful categories (nurseries, colleges,
   town halls, post offices, police and fire stations, museums, arts centres, city farms...).

Output is deterministic: rows sorted by (type, name, id), keys sorted, coordinates 5 dp.
"""

from __future__ import annotations

import difflib
import json
import math
import re
import unicodedata
from collections import Counter, defaultdict
from pathlib import Path

import duckdb

STAGED = Path.home() / '.cache' / 'hd1-place-raw' / 'staged'
REPO = Path(__file__).resolve().parents[2]
OUT = REPO / 'static' / 'place' / 'data' / 'assets'

AS_OF_EXPORT = '2026-12-04'

TYPES = [
    'school',
    'gp_practice',
    'pharmacy',
    'dentist',
    'hospital_clinic',
    'care_home',
    'library',
    'community_centre',
    'place_of_worship',
    'sports_facility',
    'park_open_space',
    'food_bank_social_support',
    'youth_centre',
    'transport_stop',
    'other',
]

# Data `source` code -> provenance source_ids.
SOURCES = {
    'gias': ['dfe-gias'],
    'nhs_ods': ['nhs-ods'],
    'cqc': ['cqc-active-locations'],
    'active_places': ['sport-england-active-places'],
    'naptan': ['dft-naptan'],
    'overture': ['overture-places'],
    'osm': ['openstreetmap'],
    'osm+overture': ['openstreetmap', 'overture-places'],
}

# Register-owned types: Overture/OSM rows that are left after duplicate removal are dropped.
REGISTER_OWNED = {'school', 'gp_practice', 'pharmacy', 'dentist', 'care_home', 'sports_facility', 'transport_stop'}

COLUMNS = ['id', 'name', 'type', 'lat', 'lng', 'source', 'subtype']

LONDON_BOROUGHS = {
    'E09000001': 'City of London', 'E09000002': 'Barking and Dagenham', 'E09000003': 'Barnet',
    'E09000004': 'Bexley', 'E09000005': 'Brent', 'E09000006': 'Bromley', 'E09000007': 'Camden',
    'E09000008': 'Croydon', 'E09000009': 'Ealing', 'E09000010': 'Enfield', 'E09000011': 'Greenwich',
    'E09000012': 'Hackney', 'E09000013': 'Hammersmith and Fulham', 'E09000014': 'Haringey',
    'E09000015': 'Harrow', 'E09000016': 'Havering', 'E09000017': 'Hillingdon', 'E09000018': 'Hounslow',
    'E09000019': 'Islington', 'E09000020': 'Kensington and Chelsea', 'E09000021': 'Kingston upon Thames',
    'E09000022': 'Lambeth', 'E09000023': 'Lewisham', 'E09000024': 'Merton', 'E09000025': 'Newham',
    'E09000026': 'Redbridge', 'E09000027': 'Richmond upon Thames', 'E09000028': 'Southwark',
    'E09000029': 'Sutton', 'E09000030': 'Tower Hamlets', 'E09000031': 'Waltham Forest',
    'E09000032': 'Wandsworth', 'E09000033': 'Westminster',
}

P_GIAS = STAGED / 'gias-schools' / 'gias_schools_london_open.parquet'
P_ODS = STAGED / 'nhs-ods' / 'nhs_ods_london_sites.parquet'
P_CQC = STAGED / 'cqc' / 'cqc_locations_london.parquet'
P_AP = STAGED / 'transport-sport' / 'active_places_sites_london.parquet'
P_NAP = STAGED / 'transport-sport' / 'naptan_stops_london.parquet'
P_OVT = STAGED / 'overture-assets' / 'overture_assets_london.parquet'
P_OSM = STAGED / 'osm-assets' / 'osm_assets_london.parquet'

STATS: dict[str, Counter] = defaultdict(Counter)


# ---------------------------------------------------------------------------------------------
# Small helpers


def db() -> duckdb.DuckDBPyConnection:
    con = duckdb.connect()
    con.execute("SET threads=2; SET memory_limit='2GB'")
    return con


def rows(con: duckdb.DuckDBPyConnection, sql: str) -> list[dict]:
    rel = con.sql(sql)
    cols = rel.columns
    return [dict(zip(cols, r)) for r in rel.fetchall()]


def haversine_m(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    r = 6371008.8
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = p2 - p1
    dl = math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(min(1.0, math.sqrt(a)))


class Grid:
    """Point bucket index, cells of about 330 m at London's latitude."""

    DLAT = 0.003
    DLNG = 0.0048

    def __init__(self) -> None:
        self.cells: dict[tuple[int, int], list[dict]] = defaultdict(list)

    def key(self, lat: float, lng: float) -> tuple[int, int]:
        return (math.floor(lat / self.DLAT), math.floor(lng / self.DLNG))

    def add(self, rec: dict) -> None:
        self.cells[self.key(rec['lat'], rec['lng'])].append(rec)

    def near(self, lat: float, lng: float, radius_m: float) -> list[tuple[float, dict]]:
        ky, kx = self.key(lat, lng)
        span = max(1, math.ceil(radius_m / 330))
        out = []
        for dy in range(-span, span + 1):
            for dx in range(-span, span + 1):
                for rec in self.cells.get((ky + dy, kx + dx), ()):
                    d = haversine_m(lat, lng, rec['lat'], rec['lng'])
                    if d <= radius_m:
                        out.append((d, rec))
        out.sort(key=lambda t: (t[0], t[1]['id']))
        return out


# ---------------------------------------------------------------------------------------------
# Names

STOPWORDS = {'the', 'and', 'of', 'at', 'in', 'on', 'for', 'ltd', 'limited', 'plc', 'llp', 'cic', 'uk', 'london', 'a'}
SYNONYMS = {'saint': 'st', 'center': 'centre', 'centres': 'centre', 'cofe': 'ce', 'chemists': 'chemist', 'surgeries': 'surgery'}
GENERIC = {
    'school', 'schools', 'primary', 'secondary', 'academy', 'infant', 'infants', 'junior', 'juniors', 'nursery',
    'college', 'surgery', 'medical', 'centre', 'practice', 'health', 'healthcare', 'group', 'pharmacy', 'chemist',
    'dental', 'dentist', 'dentists', 'dentistry', 'clinic', 'care', 'home', 'house', 'church', 'park', 'library',
    'community', 'hall', 'sports', 'sport', 'club', 'station', 'hospital', 'ce', 'rc', 'catholic', 'jmi', 'road',
    'street', 'lane', 'st', 'mosque', 'gardens', 'garden', 'playground', 'leisure', 'fitness', 'gym', 'nhs',
    'trust', 'foundation', 'services', 'service', 'smile', 'family', 'doctors', 'partners', 'boots', 'lloyds',
}
PERSON_TITLE = re.compile(r'^\s*(dr|mr|mrs|ms|miss|mx|prof|professor|cllr)\.?\s', re.I)
ORG_WORD = re.compile(
    r'\b(surgery|practice|partners|centre|center|clinic|medical|health|dental|pharmacy|chemist|group|'
    r'hospital|school|church|hall|home|house|trust|ltd|limited|services?|associates)\b',
    re.I,
)


def guard_personal_name(name: str | None) -> str | None:
    """Null a name that looks like an individual (title + name, no organisation word)."""
    if not name:
        return None
    name = re.sub(r'\s+', ' ', name).strip()
    if not name:
        return None
    if PERSON_TITLE.match(name) and not ORG_WORD.search(name):
        return None
    return name


def norm_tokens(name: str | None) -> tuple[str, ...]:
    if not name:
        return ()
    s = unicodedata.normalize('NFKD', name).encode('ascii', 'ignore').decode().lower()
    s = s.replace('&', ' and ').replace("'", '').replace('’', '')
    s = s.replace('church of england', ' ce ')
    s = re.sub(r'\bc\s*of\s*e\b', ' ce ', s)
    s = re.sub(r'\broman catholic\b', ' rc ', s)
    s = re.sub(r'[^a-z0-9]+', ' ', s)
    toks = [SYNONYMS.get(t, t) for t in s.split()]
    return tuple(t for t in toks if t not in STOPWORDS)


def name_scores(a: tuple[str, ...], b: tuple[str, ...]) -> tuple[float, float]:
    """(sequence ratio of the normalised names, token containment on distinctive tokens)."""
    if not a or not b:
        return (0.0, 0.0)
    sa, sb = ' '.join(a), ' '.join(b)
    if sa == sb:
        return (1.0, 1.0)
    seq = difflib.SequenceMatcher(None, sa, sb, autojunk=False).ratio()
    da, dbb = set(a) - GENERIC, set(b) - GENERIC
    if da and dbb:
        cont = len(da & dbb) / min(len(da), len(dbb))
    elif not da and not dbb:
        cont = len(set(a) & set(b)) / min(len(set(a)), len(set(b)))
    else:
        cont = 0.0
    return (seq, cont)


KEEP_UPPER = {'NHS', 'GP', 'GPS', 'UK', 'CIC', 'LLP', 'PLC', 'DLR', 'YMCA', 'YWCA', 'HM', 'II', 'III', 'IV',
              'CE', 'RC', 'JMI', 'UCL', 'KCL', 'LSE', 'BBC', 'GLL', 'ESN', 'SEN', 'PRU', 'MS', 'HIV', 'A&E', 'CofE'}
TITLE_LOWER = {'ST', 'DR', 'MR', 'MRS', 'LTD', 'RD', 'SQ', 'MT', 'CT', 'NR', 'BR'}
SMALL_WORDS = {'and', 'of', 'the', 'at', 'in', 'on', 'for', 'upon', 'by', 'to', 'with', 'de', 'la', 'le', 'du'}


def _cap_part(part: str, first: bool) -> str:
    if not part:
        return part
    core = re.sub(r'[^A-Za-z0-9&]', '', part)
    if core in KEEP_UPPER or (len(core) == 1 and core.isalpha()):
        return part
    if (core and not re.search(r'[AEIOUY]', core) and core.isalpha() and len(core) <= 4
            and core not in TITLE_LOWER):
        return part  # acronym-like (no vowels), e.g. "HSBC" kept, "ST" title-cased
    low = part.lower()
    if not first and re.sub(r'[^a-z]', '', low) in SMALL_WORDS:
        return low
    if re.match(r'^\d', low):
        return low  # 1ST -> 1st
    # capitalise the first letter after any leading punctuation
    return re.sub(r'^([^a-z]*)([a-z])', lambda m: m.group(1) + m.group(2).upper(), low, count=1)


def smart_title(name: str | None) -> str | None:
    """Title-case an ALL-CAPS register name; leave mixed-case names alone."""
    if not name or re.search(r'[a-z]', name):
        return name
    words = name.split()
    out = []
    for i, w in enumerate(words):
        parts = w.split('-')
        out.append('-'.join(_cap_part(p, first=(i == 0 and j == 0)) for j, p in enumerate(parts)))
    return ' '.join(out)


def humanise(code: str | None) -> str | None:
    if not code:
        return None
    s = code.replace('_', ' ').strip()
    return s[:1].upper() + s[1:] if s else None


def rec(id_: str, name: str | None, type_: str, lat: float, lng: float, source: str, subtype: str | None,
        borough: str | None, **extra) -> dict:
    r = {
        'id': id_,
        'name': name,
        'type': type_,
        'lat': float(lat),
        'lng': float(lng),
        'source': source,
        'subtype': subtype,
        'borough': borough,
        'tok': norm_tokens(name),
    }
    r.update(extra)
    return r


# ---------------------------------------------------------------------------------------------
# Register sources


def load_gias(con) -> list[dict]:
    phase_label = {
        'Primary': 'Primary school', 'Secondary': 'Secondary school', 'Nursery': 'Nursery school',
        '16 plus': 'Sixth form (16 plus)', 'All-through': 'All-through school', 'Middle deemed primary': 'Middle school',
        'Middle deemed secondary': 'Middle school',
    }
    group_label = {
        'Independent schools': 'Independent school', 'Special schools': 'Special school',
        'Universities': 'University', 'Colleges': 'Further education college',
    }
    out = []
    for r in rows(con, f"""
        select urn, establishment_name, type_group, type_name, phase, lat, lon, point_lad21cd
        from '{P_GIAS}'
        where point_in_london and lon is not null and lat is not null and point_lad21cd like 'E09%'
    """):
        if 'special' in (r['type_name'] or '').lower() and 'post 16' not in r['type_name'].lower():
            subtype = 'Special school'
        else:
            subtype = group_label.get(r['type_group']) or phase_label.get(r['phase']) or r['type_name']
        out.append(rec(f"gias:{r['urn']}", r['establishment_name'], 'school', r['lat'], r['lon'], 'gias', subtype,
                       r['point_lad21cd'], urn=str(r['urn'])))
    STATS['register']['gias'] = len(out)
    return out


def load_ods(con) -> list[dict]:
    mapping = {
        'gp_practice': ('gp_practice', 'GP practice'),
        'gp_branch_surgery': ('gp_practice', 'GP branch surgery'),
        'pharmacy': ('pharmacy', 'Pharmacy'),
        'dental_practice': ('dentist', 'NHS dental practice'),
    }
    out = []
    for r in rows(con, f"""
        select ods_code, name, site_type, lat, lon, borough_code
        from '{P_ODS}'
        where site_type in ('gp_practice', 'gp_branch_surgery', 'pharmacy', 'dental_practice')
          and lat is not null and lon is not null and borough_code like 'E09%'
    """):
        type_, subtype = mapping[r['site_type']]
        out.append(rec(f"ods:{r['ods_code']}", smart_title(r['name']), type_, r['lat'], r['lon'], 'nhs_ods', subtype,
                       r['borough_code']))
    STATS['register']['nhs_ods'] = len(out)
    return out


CQC_TYPES = {
    'care_home_residential': ('care_home', 'Care home'),
    'care_home_nursing': ('care_home', 'Care home with nursing'),
    'hospital_nhs': ('hospital_clinic', 'NHS hospital'),
    'hospital_independent': ('hospital_clinic', 'Independent hospital'),
    'hospice': ('hospital_clinic', 'Hospice'),
    'community_health': ('hospital_clinic', 'Community health service'),
    'mental_health_service': ('hospital_clinic', 'Mental health service'),
    'substance_misuse_service': ('hospital_clinic', 'Drug and alcohol service'),
}


def load_cqc(con) -> list[dict]:
    types = ', '.join(f"'{t}'" for t in CQC_TYPES)
    out = []
    for r in rows(con, f"""
        select location_id, location_name, location_type, lat, lon, borough_code
        from '{P_CQC}'
        where location_type in ({types})
          and site_role = 'service_delivered_on_site'
          and not dormant and count_for_provision
          and lat is not null and lon is not null and borough_code like 'E09%'
    """):
        type_, subtype = CQC_TYPES[r['location_type']]
        out.append(rec(f"cqc:{r['location_id']}", r['location_name'], type_, r['lat'], r['lon'], 'cqc', subtype,
                       r['borough_code']))
    STATS['register']['cqc'] = len(out)
    return out


def load_active_places(con) -> list[dict]:
    out = []
    for r in rows(con, f"""
        select site_id, site_name, coalesce(facility_types_operational, facility_types) as facilities,
               access_type, lat, lon, borough_code
        from '{P_AP}'
        where site_status in ('operational', 'no_grass_pitches_currently_marked_out')
          and lat is not null and lon is not null and borough_code like 'E09%'
    """):
        facilities = ', '.join(sorted(set(r['facilities'] or [])))
        subtype = facilities or 'Sports site'
        if r['access_type']:
            subtype += f" ({r['access_type']} access)"
        out.append(rec(f"ap:{r['site_id']}", smart_title(r['site_name']), 'sports_facility', r['lat'], r['lon'],
                       'active_places', subtype, r['borough_code']))
    STATS['register']['active_places'] = len(out)
    return out


STATION_WORDS = {'station', 'rail', 'underground', 'dlr', 'tram', 'stop', 'pier', 'london', 'entrance', 'stn',
                 'main', 'line'}
STOP_INDICATOR = re.compile(r'^Stop [A-Z0-9]{1,3}$')
HUB_PRIORITY = {'RLY': 0, 'MET': 1, 'RSE': 2, 'TMU': 3, 'PLT': 4, 'FTD': 5}


def station_label(mode: str, atcos: list[str], name: str) -> str:
    if mode == 'rail':
        return 'Rail station'
    if mode == 'ferry':
        return 'Pier'
    joined = ' '.join(atcos)
    if 'ZZRL' in joined or 'Lido Railway' in name:
        return 'Heritage railway stop'
    if 'ZZLU' in joined or 'Underground' in name:
        return 'Underground station'
    if 'ZZDL' in joined or 'DLR' in name:
        return 'DLR station'
    if 'ZZCR' in joined or 'Tram' in name:
        return 'Tram stop'
    if 'ZZAL' in joined:
        return 'Cable car station'
    return 'Metro station'


def load_naptan(con) -> list[dict]:
    data = rows(con, f"""
        select atco_code, common_name, indicator, stop_type, mode, lat, lon, borough_code
        from '{P_NAP}'
        where lat is not null and lon is not null and borough_code like 'E09%'
        order by atco_code
    """)
    out = []
    stations = []
    for r in data:
        if r['mode'] == 'bus':
            name = r['common_name']
            ind = (r['indicator'] or '').strip()
            if name and STOP_INDICATOR.match(ind):
                name = f'{name} ({ind})'
            subtype = 'Bus stop' if r['stop_type'] == 'BCT' else 'Bus station'
            out.append(rec(f"naptan:{r['atco_code']}", name, 'transport_stop', r['lat'], r['lon'], 'naptan', subtype,
                           r['borough_code']))
        else:
            toks = norm_tokens(r['common_name'])
            r['key'] = tuple(t for t in toks if t not in STATION_WORDS) or toks
            stations.append(r)
    STATS['register']['naptan_bus'] = len(out)

    # One point per station: union entrances, platforms and the station node of the same mode
    # within 400 m when their names (minus station words) match.
    parent = list(range(len(stations)))

    def find(i: int) -> int:
        while parent[i] != i:
            parent[i] = parent[parent[i]]
            i = parent[i]
        return i

    grid = Grid()
    for i, s in enumerate(stations):
        grid.add({'id': s['atco_code'], 'lat': s['lat'], 'lng': s['lon'], 'i': i})
    for i, s in enumerate(stations):
        for _, other in grid.near(s['lat'], s['lon'], 400):
            j = other['i']
            if j <= i or stations[j]['mode'] != s['mode']:
                continue
            a, b = s['key'], stations[j]['key']
            seq, _ = name_scores(a, b)
            if a == b or seq >= 0.85:
                ra, rb = find(i), find(j)
                if ra != rb:
                    parent[max(ra, rb)] = min(ra, rb)
    groups: dict[int, list[dict]] = defaultdict(list)
    for i, s in enumerate(stations):
        groups[find(i)].append(s)
    for members in groups.values():
        members.sort(key=lambda m: (HUB_PRIORITY.get(m['stop_type'], 9), m['atco_code']))
        hub = members[0]
        if hub['stop_type'] in ('RLY', 'MET', 'FTD'):
            lat, lng = hub['lat'], hub['lon']
        else:
            lat = sum(m['lat'] for m in members) / len(members)
            lng = sum(m['lon'] for m in members) / len(members)
        label = station_label(hub['mode'], [m['atco_code'] for m in members], hub['common_name'] or '')
        out.append(rec(f"naptan:{hub['atco_code']}", hub['common_name'], 'transport_stop', lat, lng, 'naptan', label,
                       hub['borough_code']))
        STATS['naptan_stations'][label] += 1
    STATS['register']['naptan_station_nodes'] = len(stations)
    STATS['register']['naptan_stations'] = len(groups)
    return out


# ---------------------------------------------------------------------------------------------
# Open sources

OVERTURE_OTHER = {
    'preschool': 'Nursery or pre-school',
    'child_care_and_day_care': 'Nursery or childcare',
    'day_care_preschool': 'Nursery or childcare',
    'college_university': 'College or university',
    'business_school': 'College or university',
    'engineering_school': 'College or university',
    'law_school': 'College or university',
    'medical_sciences_school': 'College or university',
    'dentistry_school': 'College or university',
    'adult_education_center': 'Adult education',
    'post_office': 'Post office',
    'town_hall': 'Town hall',
    'police_station': 'Police station',
    'fire_station': 'Fire station',
    'courthouse': 'Court',
    'social_club': 'Social club',
    'veterans_organization': 'Veterans organisation',
    'urban_farm': 'City farm',
    'cemetery': 'Cemetery',
    'housing_authority': 'Housing office',
    'social_security_service': 'Jobcentre or benefits office',
    'pension_office': 'Pension office',
    'registry_office': 'Register office',
    'health_department': 'Public health office',
}
OVERTURE_LABEL = {
    'elementary_school': 'Primary school', 'high_school': 'Secondary school', 'middle_school': 'Middle school',
    'family_practice': 'GP practice', 'christian_place_of_worship': 'Church', 'muslim_place_of_worship': 'Mosque',
    'jewish_place_of_worship': 'Synagogue', 'sikh_place_of_worship': 'Gurdwara', 'hindu_place_of_worship': 'Temple',
    'buddhist_place_of_worship': 'Temple', 'roman_catholic_place_of_worship': 'Catholic church',
    'community_center': 'Community centre', 'civic_center': 'Civic centre', 'cultural_center': 'Cultural centre',
    'youth_organization': 'Youth organisation', 'scout_hall': 'Scout hall', 'social_and_human_service': 'Social services',
    'senior_citizen_service': 'Older people service', 'gay_and_lesbian_services_organization': 'LGBT+ services',
    'disability_services_and_support_organization': 'Disability support',
}


def load_overture(con) -> list[dict]:
    out = []
    for r in rows(con, f"""
        select overture_id, name, asset_type, source_category, confidence, operating_status, org_office_possible,
               lat, lon, borough_code
        from '{P_OVT}'
        where lat is not null and lon is not null and borough_code like 'E09%'
    """):
        STATS['overture']['in'] += 1
        if (r['confidence'] or 0) < 0.5:
            STATS['overture']['drop_confidence_lt_0_5'] += 1
            continue
        if r['operating_status'] == 'temporarily_closed':
            STATS['overture']['drop_temporarily_closed'] += 1
            continue
        type_ = r['asset_type']
        cat = r['source_category']
        if type_ == 'other':
            if cat in OVERTURE_OTHER:
                subtype = OVERTURE_OTHER[cat]
            elif cat and cat.endswith('museum'):
                subtype = 'Museum'
            else:
                STATS['overture']['drop_other_category'] += 1
                continue
        else:
            subtype = OVERTURE_LABEL.get(cat) or (
                humanise(cat).replace(' place of worship', '').capitalize() if cat and 'place_of_worship' in cat
                else humanise(cat))
        name = guard_personal_name(r['name'])
        if not name and type_ == 'other':
            STATS['overture']['drop_other_unnamed'] += 1
            continue
        out.append(rec(f"ovt:{r['overture_id']}", name, type_, r['lat'], r['lon'], 'overture', subtype,
                       r['borough_code'], confidence=float(r['confidence'] or 0)))
    STATS['overture']['kept_after_filters'] = len(out)
    return out


OSM_LABEL = {
    'leisure=playground': 'Playground', 'leisure=park': 'Park', 'leisure=pitch': 'Pitch',
    'leisure=sports_centre': 'Sports centre', 'leisure=fitness_centre': 'Fitness centre',
    'amenity=community_centre': 'Community centre', 'amenity=library': 'Library', 'amenity=school': 'School',
    'amenity=doctors': 'Doctors', 'amenity=pharmacy': 'Pharmacy', 'amenity=hospital': 'Hospital',
    'amenity=clinic': 'Clinic', 'amenity=social_facility': 'Social facility', 'amenity=dentist': 'Dentist',
    'healthcare=dentist': 'Dentist', 'amenity=arts_centre': 'Arts centre', 'amenity=townhall': 'Town hall',
    'amenity=nursing_home': 'Nursing home',
}
RELIGION_LABEL = {'christian': 'Church', 'muslim': 'Mosque', 'jewish': 'Synagogue', 'hindu': 'Hindu temple',
                  'sikh': 'Gurdwara', 'buddhist': 'Buddhist temple', 'multifaith': 'Multi-faith', 'jain': 'Jain temple'}


def load_osm(con) -> list[dict]:
    out = []
    for r in rows(con, f"""
        select osm_key, name, asset_type, asset_subtype, access, religion, ref_edubase, probable_duplicate_of,
               lat, lon, borough_code
        from '{P_OSM}'
        where lat is not null and lon is not null and borough_code like 'E09%'
    """):
        STATS['osm']['in'] += 1
        if r['probable_duplicate_of']:
            STATS['osm']['drop_probable_duplicate'] += 1
            continue
        type_ = r['asset_type']
        sub = r['asset_subtype'] or ''
        if type_ == 'other':
            if sub in ('amenity=dentist', 'healthcare=dentist'):
                type_ = 'dentist'
            elif sub not in ('amenity=arts_centre', 'amenity=townhall'):
                STATS['osm']['drop_other_healthcare_or_misc'] += 1
                continue
        access = (r['access'] or '').lower()
        if type_ in ('park_open_space', 'sports_facility') and access in ('private', 'no', 'customers', 'residents'):
            STATS['osm']['drop_private_access'] += 1
            continue
        name = guard_personal_name(r['name'])
        if not name and type_ in ('other', 'sports_facility'):
            STATS['osm']['drop_unnamed_' + type_] += 1
            continue
        if type_ == 'place_of_worship':
            subtype = RELIGION_LABEL.get(r['religion'] or '', 'Place of worship')
        else:
            subtype = OSM_LABEL.get(sub) or humanise(sub.split('=', 1)[-1].split(';')[0])
        out.append(rec(f"osm:{r['osm_key']}", name, type_, r['lat'], r['lon'], 'osm', subtype, r['borough_code'],
                       ref_edubase=(str(r['ref_edubase']).strip() if r['ref_edubase'] else None)))
    STATS['osm']['kept_after_filters'] = len(out)
    return out


# ---------------------------------------------------------------------------------------------
# Harmonisation


def dedupe_overture_internal(ovt: list[dict]) -> list[dict]:
    """Overture lists some places twice: same type and same normalised name within 50 m."""
    ovt = sorted(ovt, key=lambda r: (-r['confidence'], r['id']))
    grid = Grid()
    kept = []
    for r in ovt:
        dup = False
        if r['tok']:
            for _, o in grid.near(r['lat'], r['lng'], 50):
                if o['type'] == r['type'] and o['tok'] == r['tok']:
                    dup = True
                    break
        if dup:
            STATS['overture']['drop_internal_duplicate'] += 1
            continue
        grid.add(r)
        kept.append(r)
    return kept


# Overture and OSM file many GP surgeries and health centres under hospital/clinic, so those rows
# are also checked against the GP, dental and pharmacy registers.
RELATED_REGISTER_TYPES = {'hospital_clinic': ('hospital_clinic', 'gp_practice', 'dentist', 'pharmacy')}


def drop_register_duplicates(candidates: list[dict], registers: list[dict]) -> list[dict]:
    by_type: dict[str, Grid] = defaultdict(Grid)
    for r in registers:
        by_type[r['type']].add(r)
    urns = {r['urn'] for r in registers if r.get('urn')}
    kept = []
    for c in candidates:
        t = c['type']
        if t not in by_type:
            kept.append(c)
            continue
        src = c['source']
        if c.get('ref_edubase') and c['ref_edubase'] in urns:
            STATS[src][f'drop_dup_of_register_id:{t}'] += 1
            continue
        dup = False
        if c['tok']:
            for rt in RELATED_REGISTER_TYPES.get(t, (t,)):
                for d, r in by_type[rt].near(c['lat'], c['lng'], 250):
                    seq, cont = name_scores(c['tok'], r['tok'])
                    if (d <= 50 and max(seq, cont) >= 0.6) or seq >= 0.9:
                        dup = True
                        break
                if dup:
                    break
        if dup:
            STATS[src][f'drop_dup_of_register:{t}'] += 1
            continue
        if t in REGISTER_OWNED:
            STATS[src][f'drop_not_in_register:{t}'] += 1
            continue
        kept.append(c)
    return kept


# Overture rows that no OSM feature confirms must carry a name that fits their type in these
# categories, where Overture mixes in corporate libraries, retail parks, offices and beauty clinics.
OVERTURE_ONLY_GATE = {
    'library': (re.compile(r'librar', re.I), None),
    'hospital_clinic': (
        re.compile(r'hospital|clinic|health|medical|nhs|hospice|surgery|treatment|rehab|recovery|maternity|birth|'
                   r'dialysis|cancer|mental|blood|walk.in|urgent|emergency|centre|center|unit', re.I),
        None,
    ),
    'food_bank_social_support': (
        re.compile(r'food|bank|pantry|larder|kitchen|fridge|meal|shelter|hostel|homeless|night|advice|citizens|'
                   r'drop.?in|day cent|centre|center|hub|support|communit|older|age uk|carers|disab|deaf|blind|'
                   r'volunteer|famil|welfare|relief|mission|project|aid\b', re.I),
        re.compile(r'social work|care group|care services|homecare|home care|domiciliary|agency|recruit|consult',
                   re.I),
    ),
    'community_centre': (
        re.compile(r'communit|centre|center|hall|hub|association|neighbourhood|tenants|residents|\btra\b|village|'
                   r'cultural|institute|club|house|space|pavilion', re.I),
        None,
    ),
    'park_open_space': (
        re.compile(r'park|garden|green|common|heath|wood|field|recreation|\brec\b|play|meadow|marsh|nature|reserve|'
                   r'open space|square|allotment|orchard|forest|lido|pond|lake|walk|churchyard', re.I),
        re.compile(r'retail park|business park|industrial|trading|car park|food|shopping|estate agent', re.I),
    ),
}
OVERTURE_OTHER_EXCLUDE = re.compile(r'post ?box|parcel|locker|inpost|amazon', re.I)
# Applied to every Overture/OSM row (merged or not).
SAFEGUARDING = re.compile(r'refuge|domestic (abuse|violence)|women.?s aid|safe ?house|halfway house', re.I)
CLINIC_EXCLUDE = re.compile(r'cupping|aesthetic|cosmetic|botox|beauty|laser|hair|skin|derma|\bvet|veterinary|'
                            r'\bpet\b|dental|dentist|optic|physio|chiropract|osteopath|acupunct|massage|spa\b', re.I)
GP_LIKE = re.compile(r'medical (centre|center|practice|group)|surgery|group practice|family practice|'
                     r'(&|and) partners|\bgp\b', re.I)


def overture_only_ok(v: dict) -> bool:
    if v['type'] == 'other' and v['name'] and OVERTURE_OTHER_EXCLUDE.search(v['name']):
        return False
    gate = OVERTURE_ONLY_GATE.get(v['type'])
    if not gate:
        return True
    keep, exclude = gate
    name = v['name'] or ''
    return bool(keep.search(name)) and not (exclude and exclude.search(name))


def open_row_ok(r: dict) -> str | None:
    """Return a drop reason for an Overture/OSM row, or None to keep it."""
    name = r['name'] or ''
    if SAFEGUARDING.search(name):
        return 'safeguarding_name'
    if r['type'] == 'hospital_clinic':
        if CLINIC_EXCLUDE.search(name):
            return 'cosmetic_or_practitioner_clinic'
        if GP_LIKE.search(name):
            return 'gp_surgery_not_in_ods'  # GP practices are owned by NHS ODS
    return None


def merge_overture_osm(ovt: list[dict], osm: list[dict]) -> list[dict]:
    grid = Grid()
    for o in osm:
        if o['tok']:
            grid.add(o)
    merged_into: dict[str, dict] = {}
    used: set[str] = set()
    out = []
    for v in sorted(ovt, key=lambda r: r['id']):
        best = None
        if v['tok']:
            for d, o in grid.near(v['lat'], v['lng'], 30):
                if o['type'] != v['type'] or o['id'] in used:
                    continue
                seq, cont = name_scores(v['tok'], o['tok'])
                score = max(seq, cont)
                if score >= 0.6 and (best is None or (score, -d) > best[0]):
                    best = ((score, -d), o)
        if best is None:
            if overture_only_ok(v):
                out.append(v)
            else:
                STATS['overture']['drop_unconfirmed_name_gate:' + v['type']] += 1
            continue
        o = best[1]
        used.add(o['id'])
        merged_into[o['id']] = v
        STATS['merge']['osm+overture:' + v['type']] += 1
    for o in osm:
        if o['id'] in merged_into:
            v = merged_into[o['id']]
            m = dict(o)
            m['id'] = f"{o['id']}|{v['id']}"
            m['source'] = 'osm+overture'
            m['name'] = o['name'] or v['name']
            m['subtype'] = o['subtype'] or v['subtype']
            out.append(m)
        else:
            out.append(o)
    return out


# ---------------------------------------------------------------------------------------------
# Output


def rnd(x: float) -> float:
    v = round(x, 5)
    return 0.0 if v == 0 else v


def write_json(path: Path, obj) -> int:
    text = json.dumps(obj, ensure_ascii=False, separators=(',', ':'), sort_keys=True)
    path.write_text(text + '\n', encoding='utf-8')
    return path.stat().st_size


def first_value(con, sql: str):
    r = con.sql(sql).fetchall()
    return r[0][0] if r else None


def provenance(con) -> list[dict]:
    ogl = 'OGL-UK-3.0'
    ogl_url = 'https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/'
    nap_attr = first_value(con, f"select attribution from '{P_NAP}' limit 1")
    common = (
        'Exported by scripts/place/export_assets.py into one asset vocabulary (school, gp_practice, pharmacy, '
        'dentist, hospital_clinic, care_home, library, community_centre, place_of_worship, sports_facility, '
        'park_open_space, food_bank_social_support, youth_centre, transport_stop, other), sharded by borough. '
        'Registers own their types (GIAS schools, NHS ODS GP/pharmacy/dentist, CQC care homes, Active Places sports '
        'sites, NaPTAN stops). Overture and OSM rows of those types are dropped as duplicates when within 50 m with a '
        'similar name, within 250 m with the same name, or sharing a register ID (OSM ref:edubase = GIAS URN); the '
        'Overture/OSM rows of those types that remain are dropped too, because they are mostly agencies, tutors, '
        'offices and private businesses outside the register. Hospital and clinic sites from CQC are kept alongside '
        'Overture/OSM hospitals and clinics that duplicate neither them nor a GP, dental or pharmacy register record; '
        'Overture/OSM clinics named like a GP surgery, a cosmetic clinic or a single-therapy practitioner are left '
        'out. For the other types, an Overture place and an OSM feature of the same type within 30 m with a similar '
        'name become one row that keeps both ids. Names that suggest a refuge or domestic abuse service are never '
        'published. '
        'Coordinates rounded to 5 decimal places. Missing names stay null.'
    )
    return [
        {
            'source_id': 'dfe-gias',
            'title': 'Get Information About Schools: all establishment data (open London establishments)',
            'publisher': 'Department for Education',
            'source_url': 'https://get-information-schools.service.gov.uk/Downloads',
            'licence': ogl,
            'licence_url': ogl_url,
            'attribution': 'Contains public sector information licensed under the Open Government Licence v3.0 '
                           '(Department for Education, Get Information About Schools).',
            'retrieved_at': '2026-12-04',
            'as_of': '2026-12-04',
            'resolution': 'point (establishment)',
            'method': 'Open and open-but-proposed-to-close establishments of every type in London LAs, placed at the '
                      'GIAS easting/northing (11 at postcode centroids from postcodes.io) and assigned to the borough '
                      'that contains the point; 8 establishments outside London or without a location are left out. '
                      + common,
            'evidence_type': 'directory_listing',
        },
        {
            'source_id': 'nhs-ods',
            'title': 'NHS Organisation Data Service: GP practices, branch surgeries, pharmacies and dental practices',
            'publisher': 'NHS England',
            'source_url': 'https://www.odsdatasearchandexport.nhs.uk/',
            'licence': ogl,
            'licence_url': ogl_url,
            'attribution': 'Contains public sector information licensed under the Open Government Licence v3.0. '
                           'Source: NHS England Organisation Data Service. Contains OS data © Crown copyright and '
                           'database right; Contains Royal Mail data © Royal Mail copyright and database right; '
                           'Source: Office for National Statistics licensed under the Open Government Licence v3.0.',
            'retrieved_at': '2026-12-04',
            'as_of': '2026-12-04',
            'resolution': 'point (postcode centroid)',
            'method': 'Active records from the epraccur (GP practices, role RO76), ebranchs, edispensary (pharmacies, '
                      'RO182) and egdpprac (NHS dental practices) reports, geocoded to the postcode centroid with '
                      'postcodes.io. Names that look like an individual were nulled at staging. Dispensing appliance '
                      'contractors, optical sites, trust sites, care home sites (CQC is used) and independent provider '
                      'sites are not included. Pharmacies include distance-selling pharmacies, which ODS does not '
                      'distinguish. ' + common,
            'evidence_type': 'directory_listing',
        },
        {
            'source_id': 'cqc-active-locations',
            'title': 'CQC care directory (HSCA active locations): care homes, hospitals, hospices and community '
                     'health sites',
            'publisher': 'Care Quality Commission',
            'source_url': 'https://www.cqc.org.uk/about-us/transparency/using-cqc-data',
            'licence': ogl,
            'licence_url': ogl_url,
            'attribution': 'Contains Care Quality Commission data licensed under the Open Government Licence v3.0. '
                           'Source: CQC. CQC is not responsible for analysis derived from its data.',
            'retrieved_at': '2026-12-04',
            'as_of': '2026-12-01',
            'resolution': 'point (registered service location)',
            'method': 'Active, non-dormant locations where care is delivered on site, one row per dual registration '
                      '(CQC primary ID rule). Care homes with and without nursing become care_home; NHS and '
                      'independent hospitals, hospices, community health, mental health and drug and alcohol services '
                      'become hospital_clinic. Office bases (home care, supported living, ambulance) are not places '
                      'people visit and are left out. Names withheld at staging stay null. ' + common,
            'evidence_type': 'directory_listing',
        },
        {
            'source_id': 'sport-england-active-places',
            'title': 'Active Places: open sports sites in London',
            'publisher': 'Sport England',
            'source_url': 'https://www.activeplacespower.com/',
            'licence': 'CC-BY-4.0',
            'licence_url': 'https://www.activeplacespower.com/pages/license',
            'attribution': 'Contains Data © Sport England',
            'retrieved_at': '2026-12-04',
            'as_of': '2026-12-04',
            'resolution': 'point (site)',
            'method': 'Open sites with at least one non-closed facility (planned, under construction and temporarily '
                      'closed sites left out). Subtype lists the operational facility types and the most open access '
                      'type at the site (public: pay and play, free or membership; community: sports club or '
                      'community association; private). No contact names, emails or phone numbers. ' + common,
            'evidence_type': 'directory_listing',
        },
        {
            'source_id': 'dft-naptan',
            'title': 'National Public Transport Access Nodes (NaPTAN): active London stops and stations',
            'publisher': 'Department for Transport',
            'source_url': 'https://naptan.api.dft.gov.uk/v1/access-nodes?dataFormat=csv',
            'licence': ogl,
            'licence_url': ogl_url,
            'attribution': nap_attr or 'Contains public sector information licensed under the Open Government '
                                       'Licence v3.0 (DfT NaPTAN).',
            'retrieved_at': '2026-12-04',
            'as_of': '2026-12-04',
            'resolution': 'point (stop or station)',
            'method': 'Active access nodes in ATCO areas 490, 910 and 940 within London. Every bus stop is kept, '
                      'named with its TfL stop letter when it has one. Station entrances, platforms and station '
                      'nodes of the same mode within 400 m with the same name are collapsed to one point per station '
                      '(at the station node where there is one). ' + common,
            'evidence_type': 'directory_listing',
        },
        {
            'source_id': 'overture-places',
            'title': 'Overture Maps Places (release 2026-11-18.0), London community places',
            'publisher': 'Overture Maps Foundation',
            'source_url': 'https://docs.overturemaps.org/guides/places/',
            'licence': 'CDLA-Permissive-2.0',
            'licence_url': 'https://cdla.dev/permissive-2-0/',
            'attribution': '© OpenStreetMap contributors, Overture Maps Foundation. Includes data from Foursquare '
                           '(Apache-2.0).',
            'retrieved_at': '2026-12-04',
            'as_of': '2026-11-18',
            'resolution': 'point (place)',
            'method': 'Places mapped to asset types at staging (taxonomy and name rules, personal-name guard). '
                      'Rows with confidence below 0.5 or temporarily closed are left out; repeated places (same '
                      'type and name within 50 m) are kept once. "other" keeps only named nurseries, colleges, adult '
                      'education, post offices, town halls, police and fire stations, courts, museums, social clubs, '
                      'city farms, cemeteries and public service offices; charity, civic and religious organisation '
                      'offices are left out because they may be registered addresses, not places people visit; '
                      'post boxes and parcel lockers are left out. Overture-only libraries, community centres, parks '
                      'and hospitals or clinics (no OSM feature confirms them) are kept only when the name fits the '
                      'type (for example "library" for a library), which removes corporate libraries, retail parks '
                      'and beauty clinics. Overture is an aggregate of commercial and open POI data, not an official register. ' + common,
            'evidence_type': 'directory_listing',
        },
        {
            'source_id': 'openstreetmap',
            'title': 'OpenStreetMap community features, Greater London (Geofabrik extract 2026-12-03)',
            'publisher': 'OpenStreetMap contributors',
            'source_url': 'https://www.openstreetmap.org/copyright',
            'licence': 'ODbL-1.0',
            'licence_url': 'https://opendatacommons.org/licenses/odbl/1-0/',
            'attribution': '© OpenStreetMap contributors (ODbL)',
            'retrieved_at': '2026-12-04',
            'as_of': '2026-12-03',
            'resolution': 'point (feature centroid)',
            'method': 'Tagged community features (amenity, leisure, healthcare, social_facility) inside the 33 '
                      'boroughs; probable duplicates flagged at staging are left out, as are safeguarding-sensitive '
                      'social facilities (removed at staging), private parks and pitches, unnamed pitches and sports '
                      'centres, and healthcare practitioners other than dentists. Arts centres and town halls are '
                      'kept as "other". Rows merged with Overture keep both ids. This export, as a database that '
                      'contains OSM data, is available under the ODbL. ' + common,
            'evidence_type': 'directory_listing',
        },
        {
            'source_id': 'ons-lad-2021-bgc',
            'title': 'Local Authority Districts (December 2021) Boundaries UK BGC',
            'publisher': 'Office for National Statistics (Open Geography Portal)',
            'source_url': 'https://services1.arcgis.com/ESMARspQHYMw9BZ9/arcgis/rest/services/'
                          'Local_Authority_Districts_December_2021_UK_BGC_2022/FeatureServer/0',
            'licence': ogl,
            'licence_url': ogl_url,
            'attribution': 'Source: Office for National Statistics licensed under the Open Government Licence v.3.0. '
                           'Contains OS data © Crown copyright and database right 2021.',
            'retrieved_at': '2026-12-04',
            'as_of': '2025-08-11',
            'period': 'Boundaries as at 31 December 2021',
            'resolution': 'borough',
            'method': 'Used to file each asset in a borough shard. The borough is the one the source assigns at '
                      'staging: point-in-polygon on ONS LAD Dec 2021 boundaries for GIAS, Overture and NaPTAN (BGC) '
                      'and OSM (full-extent BFE); the postcode lookup for NHS ODS; the coded local authority for CQC '
                      'and Active Places. Points within about 20 m of a borough edge can fall in the neighbouring '
                      'borough.',
            'evidence_type': 'reference_geography',
        },
    ]


def main() -> None:
    con = db()
    registers = load_gias(con) + load_ods(con) + load_cqc(con) + load_active_places(con) + load_naptan(con)
    ovt = dedupe_overture_internal(load_overture(con))
    osm = load_osm(con)

    ovt = drop_register_duplicates(ovt, registers)
    osm = drop_register_duplicates(osm, registers)
    open_rows = []
    for r in merge_overture_osm(ovt, osm):
        reason = open_row_ok(r)
        if reason:
            STATS[r['source']][f"drop_{reason}:{r['type']}"] += 1
        else:
            open_rows.append(r)

    assets = registers + open_rows
    seen: set[str] = set()
    for a in assets:
        assert a['type'] in TYPES, a
        assert a['borough'] in LONDON_BOROUGHS, a
        assert a['id'] not in seen, a['id']
        seen.add(a['id'])

    OUT.mkdir(parents=True, exist_ok=True)
    for old in OUT.glob('*.json'):
        old.unlink()

    by_borough: dict[str, list[dict]] = defaultdict(list)
    for a in assets:
        by_borough[a['borough']].append(a)

    summary_rows = []
    shard_rows = []
    sizes = {}
    source_by_type: dict[str, Counter] = defaultdict(Counter)
    for code in sorted(LONDON_BOROUGHS):
        items = sorted(by_borough.get(code, []), key=lambda a: (a['type'], (a['name'] or '').lower(), a['id']))
        data_rows = [[a['id'], a['name'], a['type'], rnd(a['lat']), rnd(a['lng']), a['source'], a['subtype']]
                     for a in items]
        path = OUT / f'{code}.json'
        sizes[path.name] = write_json(path, {
            'borough_code': code,
            'borough_name': LONDON_BOROUGHS[code],
            'columns': COLUMNS,
            'rows': data_rows,
        })
        counts = Counter(a['type'] for a in items)
        for a in items:
            source_by_type[a['type']][a['source']] += 1
        summary_rows.append([code, LONDON_BOROUGHS[code]] + [counts.get(t, 0) for t in TYPES] + [len(items)])
        if items:
            lats = [r[3] for r in data_rows]
            lngs = [r[4] for r in data_rows]
            bbox = [min(lngs), min(lats), max(lngs), max(lats)]
        else:
            bbox = None
        shard_rows.append([code, path.name, len(items), bbox])

    summary = {
        'unit': 'assets',
        'as_of': AS_OF_EXPORT,
        'types': TYPES,
        'columns': ['borough_code', 'borough_name'] + TYPES + ['total'],
        'rows': summary_rows,
        'shards': {'columns': ['borough_code', 'path', 'count', 'bbox'], 'rows': shard_rows},
        'sources': SOURCES,
        'source_counts_by_type': {t: dict(sorted(source_by_type[t].items())) for t in TYPES},
        'note': 'Counts are assets in this export (0 means none listed, not missing data). bbox is '
                '[min_lng, min_lat, max_lng, max_lat] of the points in each shard.',
    }
    sizes['summary.json'] = write_json(OUT / 'summary.json', summary)
    sizes['provenance.json'] = write_json(OUT / 'provenance.json', provenance(con))

    total = sum(sizes.values())
    for name, size in sorted(sizes.items()):
        assert size < 3_000_000, (name, size)
    assert total < 25_000_000, total

    print(f'assets: {len(assets)} rows, {total / 1e6:.2f} MB in {len(sizes)} files '
          f'(largest {max(sizes.values()) / 1e3:.0f} kB)')
    by_type = Counter(a['type'] for a in assets)
    for t in TYPES:
        print(f'  {t:26s} {by_type.get(t, 0):6d}  {dict(sorted(source_by_type[t].items()))}')
    for group in sorted(STATS):
        print(group, dict(sorted(STATS[group].items())))


if __name__ == '__main__':
    main()
