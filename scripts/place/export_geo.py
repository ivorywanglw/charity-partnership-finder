"""Export London reference geography for the Place frontend (unit: geo).

Reads the staged ONS boundaries and lookups (cleaned by the data-staging workflow) and writes
static files the browser can load without a Worker or D1:

  static/place/layers/london-msoa-2021.geojson        MSOA 2021 polygons (code, name, parent_code, borough_code)
  static/place/layers/london-wards-2026.geojson       Ward May 2026 polygons (same properties)
  src/lib/place/published/layers/london-msoa-2021.json   layer manifest entries, same format as
  src/lib/place/published/layers/london-wards-2026.json  london-boroughs-2021.json
  static/place/data/geo/lookups.json                  LSOA->MSOA, LSOA->ward (best fit), LSOA->borough,
                                                      MSOA->borough, ward->borough and area names
  static/place/data/geo/provenance.json               one Provenance object per source used

Run from the repo root:
  uv run --with duckdb --with polars --with pyarrow scripts/place/export_geo.py

Output is deterministic: rows and features sorted by code, fixed key order, coordinates rounded
to 5 decimal places, no run timestamps. The script stops with an error if any check fails.
"""

from __future__ import annotations

import hashlib
import json
import os
import sys
from pathlib import Path

import duckdb

REPO = Path(__file__).resolve().parents[2]
STAGED = Path(os.environ.get("HD1_PLACE_STAGED", Path.home() / ".cache/hd1-place-raw/staged"))
RAW = STAGED.parent
BOUNDARIES = STAGED / "boundaries"

LAYERS_DIR = REPO / "static/place/layers"
MANIFEST_DIR = REPO / "src/lib/place/published/layers"
DATA_DIR = REPO / "static/place/data/geo"

MAX_FILE_BYTES = 3_000_000
MAX_UNIT_BYTES = 25_000_000
LONDON_BOROUGH_CODES = [f"E090000{i:02d}" for i in range(1, 34)]

PUBLISHER = "Office for National Statistics (Open Geography Portal)"
SUPPRESSION = "none: boundaries have no suppressed values"
LOOKUP_SUPPRESSION = "none: reference lookups have no suppressed values"
OGL = "OGL-UK-3.0"
OGL_URL = "https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/"
LAYER_MODES = ["around", "needs", "expansion"]


def fail(msg: str) -> None:
    print(f"export_geo: check failed: {msg}", file=sys.stderr)
    sys.exit(1)


def check(ok: bool, msg: str) -> None:
    if not ok:
        fail(msg)


def fetch_meta(dataset: str) -> dict:
    """The raw download record (URL, query, retrieval time) written next to each ONS file."""
    path = RAW / "ons" / dataset / "fetch.json"
    check(path.exists(), f"missing {path}")
    return json.loads(path.read_text())


def retrieved_date(meta: dict) -> str:
    return str(meta["retrieved_at"])[:10]


def with_period(text: str) -> str:
    text = text.strip()
    return text if text.endswith(".") else text + "."


def round_coords(value):
    """Round every coordinate to 5 decimal places (about 1 m). Idempotent on already rounded input."""
    if isinstance(value, list):
        return [round_coords(v) for v in value]
    if isinstance(value, float):
        r = round(value, 5)
        return 0.0 if r == 0 else r
    return value


def dump_compact(obj) -> str:
    return json.dumps(obj, ensure_ascii=False, separators=(",", ":")) + "\n"


def dump_pretty(obj) -> str:
    return json.dumps(obj, ensure_ascii=False, indent=2) + "\n"


def write(path: Path, text: str) -> int:
    data = text.encode("utf-8")
    check(len(data) < MAX_FILE_BYTES, f"{path.name} is {len(data):,} bytes, over {MAX_FILE_BYTES:,}")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)
    print(f"wrote {path.relative_to(REPO)} ({len(data):,} bytes)")
    return len(data)


# ------------------------------------------------------------------ read staged tables
con = duckdb.connect()
con.execute("SET threads=2")
con.execute("SET memory_limit='2GB'")


def rows(sql: str) -> list[tuple]:
    return con.execute(sql).fetchall()


def one(sql: str):
    result = rows(sql)
    check(len(result) == 1, f"expected one row from: {sql}")
    return result[0]


P = {name: str(BOUNDARIES / name) for name in [
    "borough_lad21.parquet",
    "london_region.parquet",
    "lookup_oa21_lsoa21_msoa21_lad.parquet",
    "lookup_lsoa21_ward.parquet",
    "lsoa21.parquet",
    "msoa21.parquet",
    "ward_wd26.parquet",
]}
for path in P.values():
    check(Path(path).exists(), f"missing {path}")

region_code, region_name = one(f"select rgn_cd, rgn_nm from '{P['london_region.parquet']}'")
check(region_code == "E12000007", f"unexpected region {region_code}")

boroughs = rows(f"select lad21cd, lad21nm from '{P['borough_lad21.parquet']}' order by lad21cd")
check([b[0] for b in boroughs] == LONDON_BOROUGH_CODES, "borough codes are not E09000001..E09000033")
borough_name = dict(boroughs)

# LSOA -> MSOA -> borough is the ONS exact-fit lookup, one row per OA.
lsoa_exact = rows(f"""
    select distinct lsoa21cd, lsoa21nm, msoa21cd, lad22cd
    from '{P['lookup_oa21_lsoa21_msoa21_lad.parquet']}' order by lsoa21cd
""")
msoas = rows(f"""
    select distinct msoa21cd, msoa21nm, lad22cd
    from '{P['lookup_oa21_lsoa21_msoa21_lad.parquet']}' order by msoa21cd
""")
lad22_names = dict(rows(f"select distinct lad22cd, lad22nm from '{P['lookup_oa21_lsoa21_msoa21_lad.parquet']}'"))
lsoa_ward = dict(
    (r[0], r[1:])
    for r in rows(f"select lsoa21cd, wd26cd, lad26cd, fit_type from '{P['lookup_lsoa21_ward.parquet']}'")
)
wards = rows(f"""
    select wd26cd, wd26nm, lad26cd, n_lsoa_bestfit
    from '{P['ward_wd26.parquet']}' order by wd26cd
""")
lad26_names = dict(rows(f"select distinct lad26cd, lad26nm from '{P['ward_wd26.parquet']}'"))

# ------------------------------------------------------------------ checks
check(len(lsoa_exact) == 4994, f"expected 4,994 London LSOAs, got {len(lsoa_exact)}")
check(len({r[0] for r in lsoa_exact}) == len(lsoa_exact), "an LSOA maps to more than one MSOA or borough")
check(len(msoas) == 1002, f"expected 1,002 London MSOAs, got {len(msoas)}")
check(len({r[0] for r in msoas}) == len(msoas), "an MSOA maps to more than one borough or name")
check(len(wards) == 704, f"expected 704 London wards, got {len(wards)}")
check(set(lsoa_ward) == {r[0] for r in lsoa_exact}, "LSOA->ward lookup LSOAs differ from the exact-fit lookup")
check({r[2] for r in msoas} <= set(borough_name), "an MSOA has a borough outside London")
check({r[2] for r in wards} <= set(borough_name), "a ward has a borough outside London")
for code, name in lad22_names.items():
    check(borough_name.get(code) == name, f"LAD22 name differs for {code}")
for code, name in lad26_names.items():
    check(borough_name.get(code) == name, f"LAD26 name differs for {code}")

msoa_borough = {r[0]: r[2] for r in msoas}
ward_borough = {r[0]: r[2] for r in wards}
ward_codes = set(ward_borough)
lsoa_rows = []
best_fit_count: dict[str, int] = {}
for lsoa_cd, lsoa_nm, msoa_cd, lad_cd in lsoa_exact:
    wd_cd, wd_lad, fit_type = lsoa_ward[lsoa_cd]
    check(bool(lsoa_nm) and bool(msoa_cd) and bool(lad_cd) and bool(wd_cd), f"missing value for {lsoa_cd}")
    check(msoa_borough[msoa_cd] == lad_cd, f"{lsoa_cd}: MSOA borough differs from LSOA borough")
    check(wd_cd in ward_codes, f"{lsoa_cd}: best-fit ward {wd_cd} not in the ward boundaries")
    check(ward_borough[wd_cd] == lad_cd == wd_lad, f"{lsoa_cd}: ward borough differs from LSOA borough")
    check(fit_type.startswith("best fit"), f"{lsoa_cd}: unexpected fit type {fit_type}")
    best_fit_count[wd_cd] = best_fit_count.get(wd_cd, 0) + 1
    lsoa_rows.append([lsoa_cd, lsoa_nm, msoa_cd, wd_cd, lad_cd])

ward_rows = []
for wd_cd, wd_nm, lad_cd, n_bestfit in wards:
    check(bool(wd_nm), f"missing ward name for {wd_cd}")
    # The staged count is null (not 0) when no LSOA best-fits the ward; keep it that way.
    expected = best_fit_count.get(wd_cd)
    check(n_bestfit == expected, f"{wd_cd}: n_lsoa_bestfit {n_bestfit} != {expected}")
    check(n_bestfit is None or n_bestfit > 0, f"{wd_cd}: zero best-fit count should be null")
    ward_rows.append([wd_cd, wd_nm, lad_cd, n_bestfit])
wards_without_lsoa = [r for r in ward_rows if r[3] is None]

# Cross-check against the staged polygon tables (the geometry source).
staged_lsoa = rows(f"select lsoa21cd, msoa21cd, lad22cd, wd26cd from '{P['lsoa21.parquet']}' order by lsoa21cd")
check([tuple(r) for r in staged_lsoa] == [(r[0], r[2], r[4], r[3]) for r in lsoa_rows],
      "lsoa21.parquet parents differ from the lookups")
staged_msoa = rows(f"select msoa21cd, msoa21nm, lad22cd from '{P['msoa21.parquet']}' order by msoa21cd")
check([tuple(r) for r in staged_msoa] == [tuple(r) for r in msoas], "msoa21.parquet differs from the lookup")

# ------------------------------------------------------------------ provenance
m_oa_bgc = fetch_meta("oa-dec-2021-bgc-v2-london")
m_oa_lu = fetch_meta("oa21-lsoa21-msoa21-lad-dec-2021-lu-v3-london")
m_wd_lu = fetch_meta("lsoa21-wd26-lad26-lu-london")
m_wd_bgc = fetch_meta("wd-may-2026-bgc-london")
m_lad_bgc = fetch_meta("lad-dec-2021-bgc-london")


def staged_attr(parquet: str) -> tuple[str, str, str]:
    licence, licence_url, attribution = one(
        f"select distinct licence, licence_url, attribution from '{P[parquet]}'"
    )
    check(licence == OGL and licence_url == OGL_URL, f"{parquet}: unexpected licence {licence}")
    return licence, licence_url, with_period(attribution)


_, _, ATTR_BOUNDARY = staged_attr("msoa21.parquet")
_, _, ATTR_WARD = staged_attr("ward_wd26.parquet")
_, _, ATTR_LOOKUP = staged_attr("lookup_oa21_lsoa21_msoa21_lad.parquet")
_, _, ATTR_WARD_LOOKUP = staged_attr("lookup_lsoa21_ward.parquet")
_, _, ATTR_LAD = staged_attr("borough_lad21.parquet")

MSOA_BOUNDARY_VERSION = "MSOA December 2021 (dissolved from OA 2021 BGC V2)"
WARD_BOUNDARY_VERSION = "Wards May 2026 BGC"

msoa_layer_prov = {
    "source_id": "ons-msoa-2021-from-oa-bgc-v2",
    "title": "Middle layer Super Output Areas (2021), from " + m_oa_bgc["item"]["title"].replace(
        " and Rural Urban Classification", ""),
    "publisher": PUBLISHER,
    "source_url": m_oa_bgc["layer_url"],
    "licence": OGL,
    "licence_url": OGL_URL,
    "attribution": ATTR_BOUNDARY,
    "retrieved_at": retrieved_date(m_oa_bgc),
    "as_of": m_oa_bgc["item"]["modified"],
    "period": "Boundaries as at 31 December 2021",
    "resolution": "msoa",
    "boundary_version": MSOA_BOUNDARY_VERSION,
    "method": (
        "Downloaded ONS Output Areas 2021 (BGC V2: generalised to 20 m and clipped to the coastline) for London; "
        "dissolved them to LSOA 2021 and then MSOA 2021 codes with the ONS OA 2021 to LSOA to MSOA to LAD "
        "exact-fit lookup (V3), so every MSOA nests in one borough; reprojected from British National Grid to "
        "WGS84 (OSGB36 to WGS 84 Helmert, about 2 m); snap-rounded coordinates to 5 decimal places (about 1 m) "
        "with no further simplification, because the BGC source is already generalised. For display only: "
        "do not compute areas or run spatial joins on this file."
    ),
    "evidence_type": "reference_geography",
    "suppression": SUPPRESSION,
}

ward_layer_prov = {
    "source_id": "ons-wd-2026-bgc",
    "title": m_wd_bgc["item"]["title"],
    "publisher": PUBLISHER,
    "source_url": m_wd_bgc["layer_url"],
    "licence": OGL,
    "licence_url": OGL_URL,
    "attribution": ATTR_WARD,
    "retrieved_at": retrieved_date(m_wd_bgc),
    "as_of": "2026-05",
    "period": "Ward boundaries as at May 2026",
    "resolution": "ward",
    "boundary_version": WARD_BOUNDARY_VERSION,
    "method": (
        "Downloaded the wards of the 33 London local authorities (LAD26CD E09) from the ONS feature service in "
        "British National Grid and used them as published (BGC: generalised to 20 m and clipped to the "
        "coastline); reprojected to WGS84 (OSGB36 to WGS 84 Helmert, about 2 m); snap-rounded coordinates to "
        "5 decimal places (about 1 m) with no further simplification. London ward codes are identical in May "
        "2024 and May 2026, so May 2024 ward statistics join on code."
    ),
    "evidence_type": "reference_geography",
    "suppression": SUPPRESSION,
}

lookup_prov = {
    "source_id": "ons-oa21-lsoa21-msoa21-lad-2021-lu-v3",
    "title": m_oa_lu["item"]["title"],
    "publisher": PUBLISHER,
    "source_url": m_oa_lu["layer_url"],
    "licence": OGL,
    "licence_url": OGL_URL,
    "attribution": ATTR_LOOKUP,
    "retrieved_at": retrieved_date(m_oa_lu),
    "as_of": "2021-12-31",
    "period": "Statistical geography as at 31 December 2021",
    "resolution": "lsoa",
    "method": (
        "Filtered the ONS exact-fit lookup to London (LAD22CD E09) and kept one row per LSOA: its MSOA and "
        "local authority, with the official LSOA and MSOA names. Exact fit: every LSOA nests in one MSOA and "
        "every MSOA in one borough. London LAD codes and names are the same from 2021 to 2026."
    ),
    "evidence_type": "reference_geography",
    "suppression": LOOKUP_SUPPRESSION,
}

ward_lookup_prov = {
    "source_id": "ons-lsoa21-wd26-lad26-lu",
    "title": m_wd_lu["item"]["title"],
    "publisher": PUBLISHER,
    "source_url": m_wd_lu["layer_url"],
    "licence": OGL,
    "licence_url": OGL_URL,
    "attribution": ATTR_WARD_LOOKUP,
    "retrieved_at": retrieved_date(m_wd_lu),
    "as_of": "2026-05",
    "period": "LSOA 2021 to wards as at May 2026",
    "resolution": "lsoa",
    "method": (
        "Filtered the ONS best-fit lookup to London (LAD26CD E09). Each LSOA is assigned to the ward that "
        "contains its population-weighted centroid; LSOAs can cross ward edges, so LSOA figures summed to "
        f"wards are approximate. {len(wards_without_lsoa)} small wards (all in the City of London) have no "
        "best-fit LSOA, so their LSOA count is null. The May 2024 lookup gives the same assignment for all "
        "London LSOAs."
    ),
    "evidence_type": "reference_geography",
    "suppression": LOOKUP_SUPPRESSION,
}

borough_prov = {
    "source_id": "ons-lad-2021-bgc",
    "title": m_lad_bgc["item"]["title"],
    "publisher": PUBLISHER,
    "source_url": m_lad_bgc["layer_url"],
    "licence": OGL,
    "licence_url": OGL_URL,
    "attribution": ATTR_LAD,
    "retrieved_at": retrieved_date(m_lad_bgc),
    "as_of": m_lad_bgc["item"]["modified"],
    "period": "Boundaries as at 31 December 2021",
    "resolution": "borough",
    "method": "Codes and names (LAD21CD, LAD21NM) of the 33 London local authorities (32 boroughs and the City of London).",
    "evidence_type": "reference_geography",
    "suppression": SUPPRESSION,
}

check(set(m_oa_bgc["item"]) >= {"title", "modified"} and set(m_lad_bgc["item"]) >= {"title", "modified"},
      "fetch.json item metadata missing")

# ------------------------------------------------------------------ boundary layers
def build_layer(*, layer_id: str, staged_web: str, names: dict[str, str], parents: dict[str, str],
                constants: dict, prov: dict) -> tuple[str, int]:
    web = json.loads((BOUNDARIES / "web" / staged_web).read_text())
    features = []
    seen = set()
    for f in web["features"]:
        code = f["properties"]["code"]
        check(code in names, f"{staged_web}: unknown code {code}")
        check(code not in seen, f"{staged_web}: duplicate code {code}")
        check(f["properties"]["name"] == names[code], f"{staged_web}: name differs for {code}")
        geom = f["geometry"]
        check(geom and geom["type"] in ("Polygon", "MultiPolygon") and geom["coordinates"],
              f"{staged_web}: empty or non-polygon geometry for {code}")
        seen.add(code)
        borough = parents[code]
        features.append({
            "type": "Feature",
            "properties": {"code": code, "name": names[code], "parent_code": borough, "borough_code": borough},
            "geometry": {"type": geom["type"], "coordinates": round_coords(geom["coordinates"])},
        })
    check(seen == set(names), f"{staged_web}: features do not cover every code")
    features.sort(key=lambda feat: feat["properties"]["code"])
    fc = {
        "type": "FeatureCollection",
        "metadata": {"layer": layer_id, "constants": constants, "provenance": prov},
        "features": features,
    }
    text = dump_compact(fc)
    return text, len(features)


def manifest_entry(*, layer_id: str, title: str, description: str, text: str, feature_count: int,
                   order: int, min_zoom: int, max_zoom: int, style: dict, legend: list, constants: dict,
                   prov: dict) -> dict:
    data = text.encode("utf-8")
    return {
        "id": layer_id,
        "title": title,
        "description": description,
        "kind": "polygon",
        "schema": "area-boundaries",
        "url": f"/place/layers/{layer_id}.geojson",
        "bytes": len(data),
        "sha256": hashlib.sha256(data).hexdigest(),
        "feature_count": feature_count,
        "public": True,
        "order": order,
        "default_visible": False,
        "min_zoom": min_zoom,
        "max_zoom": max_zoom,
        "modes": LAYER_MODES,
        "feature_id_property": "code",
        "label_property": "name",
        "style": style,
        "legend": legend,
        "constants": constants,
        "provenance": prov,
    }


written: dict[str, int] = {}

msoa_constants = {"geography_type": "msoa", "boundary_version": MSOA_BOUNDARY_VERSION}
msoa_text, msoa_n = build_layer(
    layer_id="london-msoa-2021", staged_web="msoa.geojson",
    names={r[0]: r[1] for r in msoas}, parents=msoa_borough,
    constants=msoa_constants, prov=msoa_layer_prov,
)
ward_constants = {"geography_type": "ward", "boundary_version": WARD_BOUNDARY_VERSION}
ward_text, ward_n = build_layer(
    layer_id="london-wards-2026", staged_web="ward.geojson",
    names={r[0]: r[1] for r in ward_rows}, parents=ward_borough,
    constants=ward_constants, prov=ward_layer_prov,
)

msoa_manifest = manifest_entry(
    layer_id="london-msoa-2021",
    title="MSOAs (2021)",
    description="Middle layer Super Output Areas: groups of LSOAs with 5,000 to 15,000 residents.",
    text=msoa_text, feature_count=msoa_n, order=16, min_zoom=10, max_zoom=19,
    style={"color": "#6d28d9", "weight": 1, "fill_color": "#7c3aed", "fill_opacity": 0.03},
    legend=[{"label": "MSOA 2021 boundary", "swatch": "outline", "color": "#6d28d9"}],
    constants=msoa_constants, prov=msoa_layer_prov,
)
ward_manifest = manifest_entry(
    layer_id="london-wards-2026",
    title="Wards (May 2026)",
    description="Electoral wards of the 33 London local authorities, as at May 2026.",
    text=ward_text, feature_count=ward_n, order=14, min_zoom=10, max_zoom=19,
    style={"color": "#b45309", "weight": 1.2, "fill_color": "#d97706", "fill_opacity": 0.03, "dash": "4 3"},
    legend=[{"label": "Ward boundary (May 2026)", "swatch": "outline", "color": "#b45309"}],
    constants=ward_constants, prov=ward_layer_prov,
)

written["static/place/layers/london-msoa-2021.geojson"] = write(LAYERS_DIR / "london-msoa-2021.geojson", msoa_text)
written["static/place/layers/london-wards-2026.geojson"] = write(LAYERS_DIR / "london-wards-2026.geojson", ward_text)
write(MANIFEST_DIR / "london-msoa-2021.json", dump_pretty(msoa_manifest))
write(MANIFEST_DIR / "london-wards-2026.json", dump_pretty(ward_manifest))

# ------------------------------------------------------------------ lookups
lookups = {
    "schema": "place-geo-lookups/1",
    "region": {"code": region_code, "name": region_name},
    "notes": [
        "lsoa.ward_code is the ONS best fit (the ward containing the LSOA's population-weighted centroid), "
        "not an exact fit: LSOA figures summed to wards are approximate.",
        f"ward.n_lsoa_best_fit is null for the {len(wards_without_lsoa)} wards that no LSOA best-fits "
        "(all in the City of London); use another method for ward figures there.",
        "LSOA to MSOA to borough is the ONS exact fit: every LSOA nests in one MSOA and one borough.",
        "Ward codes are May 2026 (identical to May 2024 in London).",
    ],
    "borough": {
        "columns": ["code", "name"],
        "source_ids": [borough_prov["source_id"]],
        "rows": [[code, name] for code, name in boroughs],
    },
    "msoa": {
        "columns": ["code", "name", "borough_code"],
        "source_ids": [lookup_prov["source_id"]],
        "rows": [[code, name, lad] for code, name, lad in msoas],
    },
    "ward": {
        "columns": ["code", "name", "borough_code", "n_lsoa_best_fit"],
        "source_ids": [ward_layer_prov["source_id"], ward_lookup_prov["source_id"]],
        "rows": ward_rows,
    },
    "lsoa": {
        "columns": ["code", "name", "msoa_code", "ward_code", "borough_code"],
        "source_ids": [lookup_prov["source_id"], ward_lookup_prov["source_id"]],
        "rows": lsoa_rows,
    },
}
for table in ("borough", "msoa", "ward", "lsoa"):
    codes = [r[0] for r in lookups[table]["rows"]]
    check(codes == sorted(codes) and len(set(codes)) == len(codes), f"{table} rows not sorted or unique")

provenance = [borough_prov, lookup_prov, ward_lookup_prov, ward_layer_prov, msoa_layer_prov]
# The unit provenance follows the Provenance type exactly (boundary_version lives in the manifests).
provenance = [{k: v for k, v in p.items() if k != "boundary_version"} for p in provenance]
provenance.sort(key=lambda p: p["source_id"])

written["static/place/data/geo/lookups.json"] = write(DATA_DIR / "lookups.json", dump_compact(lookups))
written["static/place/data/geo/provenance.json"] = write(DATA_DIR / "provenance.json", dump_pretty(provenance))

check(sum(written.values()) < MAX_UNIT_BYTES, "unit is over 25 MB")
print(
    f"boroughs={len(boroughs)} msoas={len(msoas)} wards={len(ward_rows)} "
    f"(no best-fit LSOA: {len(wards_without_lsoa)}) lsoas={len(lsoa_rows)}"
)
