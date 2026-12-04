"""Export public London service locations (Open Sessions) as compact static JSON for the Place frontend.

Reads the cleaned Open Referral UK tables in ~/.cache/hd1-place-raw/staged/services and writes
static/place/data/services/:

  services.json    one row per service at a London location, arrays-of-arrays with a "columns" header:
                   service_id, name, organisation_name, organisation_website, lat, lng, borough_code,
                   taxonomy_terms, schedule_summary, url
  taxonomy.json    the activity and audience terms used in services.taxonomy_terms (ORUK taxonomy shape)
  provenance.json  Provenance objects for every source included

Only rows with publication_status = 'public' are read: that is Open Sessions (CC BY 4.0). Connected Kingston
and Hounslow Connect rows are internal only (no open licence) and are never read here. No contacts, emails,
phones, descriptions or location names are exported. Organisation names the staging step flagged as possibly
a person's name are hidden (null) together with their website, and removed from service names.

Open Sessions supplies no usable taxonomy (every record carries the placeholder term "taxonomy"), so the
activity and audience terms are derived here with the keyword rules below and documented in taxonomy.json.

Run from the repo root:
  uv run --with duckdb --with polars --with pyarrow scripts/place/export_services.py
Set EXPORT_SERVICES_REPORT=1 to print the classification report to stderr.
"""
from __future__ import annotations

import datetime as dt
import json
import os
import re
import sys
from pathlib import Path
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

import duckdb

STAGED = Path("/Users/lingyiwang/.cache/hd1-place-raw/staged/services")
REPO = Path(__file__).resolve().parents[2]
OUT = REPO / "static" / "place" / "data" / "services"
RETRIEVED = "2026-12-04"
MAX_FILE_BYTES = 3 * 1024 * 1024
REPORT = os.environ.get("EXPORT_SERVICES_REPORT") == "1"

COLUMNS = [
    "service_id",
    "name",
    "organisation_name",
    "organisation_website",
    "lat",
    "lng",
    "borough_code",
    "taxonomy_terms",
    "schedule_summary",
    "url",
]

# ------------------------------------------------------------------ taxonomy (derived, documented)
# (id, term, parent_id). Parents are listed before children. Services carry the most specific id that matched;
# a filter on a parent id also matches its children (the loader expands it).
TERMS: list[tuple[str, str, str | None]] = [
    ("activity:running-walking", "Running and walking", None),
    ("activity:running", "Running (including parkrun)", "activity:running-walking"),
    ("activity:walking", "Walking", "activity:running-walking"),
    ("activity:team-sports", "Team sports", None),
    ("activity:football", "Football", "activity:team-sports"),
    ("activity:basketball", "Basketball", "activity:team-sports"),
    ("activity:volleyball", "Volleyball", "activity:team-sports"),
    ("activity:rugby", "Rugby", "activity:team-sports"),
    ("activity:cricket", "Cricket", "activity:team-sports"),
    ("activity:handball", "Handball", "activity:team-sports"),
    ("activity:netball", "Netball", "activity:team-sports"),
    ("activity:hockey", "Hockey", "activity:team-sports"),
    ("activity:american-football", "American and flag football", "activity:team-sports"),
    ("activity:dodgeball", "Dodgeball", "activity:team-sports"),
    ("activity:racket-sports", "Racket sports", None),
    ("activity:badminton", "Badminton", "activity:racket-sports"),
    ("activity:tennis", "Tennis", "activity:racket-sports"),
    ("activity:table-tennis", "Table tennis", "activity:racket-sports"),
    ("activity:squash", "Squash", "activity:racket-sports"),
    ("activity:combat-sports", "Combat sports and martial arts", None),
    ("activity:boxing", "Boxing", "activity:combat-sports"),
    ("activity:martial-arts", "Martial arts and self-defence", "activity:combat-sports"),
    ("activity:fencing", "Fencing", "activity:combat-sports"),
    ("activity:fitness", "Fitness and exercise", None),
    ("activity:fitness-classes", "Fitness classes", "activity:fitness"),
    ("activity:gym", "Gym sessions", "activity:fitness"),
    ("activity:dance", "Dance", None),
    ("activity:mind-body", "Yoga, Pilates and mind-body", None),
    ("activity:yoga", "Yoga", "activity:mind-body"),
    ("activity:pilates", "Pilates", "activity:mind-body"),
    ("activity:tai-chi", "Tai chi and qigong", "activity:mind-body"),
    ("activity:meditation", "Meditation and mindful movement", "activity:mind-body"),
    ("activity:gymnastics", "Gymnastics, cheer and tumbling", None),
    ("activity:athletics", "Athletics", None),
    ("activity:water-outdoor", "Water and outdoor activities", None),
    ("activity:swimming", "Swimming", "activity:water-outdoor"),
    ("activity:paddlesports", "Canoeing, kayaking and paddlesports", "activity:water-outdoor"),
    ("activity:fishing", "Fishing", "activity:water-outdoor"),
    ("activity:arts", "Singing, drama and creative", None),
    ("activity:multi-sport", "Multi-sport and general activity", None),
    ("audience:children-young-people", "Children and young people", None),
    ("audience:older-adults", "Older adults", None),
    ("audience:women-and-girls", "Women and girls", None),
    ("audience:disability", "Disabled people and SEND", None),
    ("audience:health-conditions", "People with health conditions", None),
]
TERM_IDS = {t[0] for t in TERMS}

# Activity keyword rules on lowercased text. Order does not matter; every rule that matches adds its term.
ACTIVITY_RULES: list[tuple[str, str]] = [
    ("activity:running", r"\b(parkrun|run|runs|running|runners?|jog|jogging)\b"),
    ("activity:walking", r"\b(walk|walks|walking|lifewalks|nordic walking)\b(?! (football|cricket|netball|basketball|rugby))"),
    ("activity:football", r"(?<!american )(?<!flag )\b(football|futsal|kick ?about|little strikers|community fc|youth fc)\b"),
    ("activity:basketball", r"\b(basketball|hoop it up|hoops?|slam dunk)\b|🏀"),
    ("activity:volleyball", r"\bvolley(ball)?\b"),
    ("activity:rugby", r"\b(rugby|rfc)\b"),
    ("activity:cricket", r"\bcricket\b"),
    ("activity:handball", r"\bhandball\b"),
    ("activity:netball", r"\bnetball\b"),
    ("activity:hockey", r"\bhockey\b"),
    ("activity:american-football", r"\b(american football|flag football)\b"),
    ("activity:dodgeball", r"\bdodgeball\b"),
    ("activity:badminton", r"\bbadminton"),
    ("activity:tennis", r"(?<!table )\btennis\b"),
    ("activity:table-tennis", r"\b(table ?tennis|ping ?pong)\b"),
    ("activity:squash", r"\bsquash\b"),
    ("activity:racket-sports", r"\b(racket|racquet)s?\b"),
    ("activity:boxing", r"(?<!thai )\bboxing\b"),
    (
        "activity:martial-arts",
        r"\b(martial arts?|karate|taekwondo|judo|jiu ?jitsu|bjj|muay thai|kickboxing|mma|choi kwang do|kung fu"
        r"|self[- ]defen[cs]e|aikido|capoeira|krav maga|dojo)\b",
    ),
    ("activity:fencing", r"\bfencing\b"),
    (
        "activity:fitness-classes",
        r"\b(fitness|bootcamp|boot camp|circuits?|hiit|cardio|aerobics|keep fit|exercise|workout|strength"
        r"|conditioning|core|step|bands|weights|clubbercise|medau|personal training|movement|flex|stretch)\b",
    ),
    ("activity:gym", r"\bgym\b"),
    (
        "activity:dance",
        r"\b(dance|dances|dancing|ballet|tap|jazz|contemporary|contemporay|street dance|hip hop|salsa|lindy hop"
        r"|zumba|swing|groove)\b",
    ),
    ("activity:yoga", r"\b(yoga|vinyasa|hatha|iyengar)\b"),
    ("activity:pilates", r"\bpilates\b"),
    ("activity:tai-chi", r"\b(tai ?chi|qigong|qi gong)\b"),
    ("activity:meditation", r"\b(meditation|mindful|mindfulness|sound bath|feldenkrais)\b"),
    ("activity:gymnastics", r"\b(gymnastics|tumble|tumbling|trampolin\w*|cheer\w*|acro)\b"),
    ("activity:athletics", r"\bathlet\w*\b"),
    ("activity:swimming", r"\b(swim|swimming|aqua\w*)\b"),
    ("activity:paddlesports", r"\b(canoe\w*|kayak\w*|paddle ?board\w*|rowing)\b"),
    ("activity:fishing", r"\b(fishing|angling)\b"),
    ("activity:arts", r"\b(sing|singing|choir|drama|theatre school|music)\b"),
]
# Only used when no other activity matched at the same stage.
MULTI_SPORT_RULE = r"\b(multi[- ]?sports?|street sports|sports?|sport n social|active explorers|movers|hobby)\b|camps?\b"

AUDIENCE_RULES: list[tuple[str, str]] = [
    (
        "audience:children-young-people",
        r"\b(junior|juniors|kids|children|child|youth(?! and community)|young people|teens?|teenagers|under[- ]?\d{1,2}'?s?|u\d{1,2}s?"
        r"|bab(y|ies)|toddlers?|primary|early years|girls|boys|school years?)\b",
    ),
    (
        "audience:older-adults",
        r"\b(over ?(50|55|60|65)'?s?|(50|55|60|65) ?(yrs|years)? ?\+|seniors|older adults?|silver swans"
        r"|walking football|walking cricket|forever young)",
    ),
    ("audience:women-and-girls", r"\b(women'?s?|woman|girls?|female|ladies|her game)\b"),
    ("audience:disability", r"\b(send|pan[- ]disability|disability|disabilities|disabled|cheerabilities|dance ability)\b"),
    (
        "audience:health-conditions",
        r"\b(dementia|cardiac|cancer|oncomove|mental health|talking therapies|sport in mind|parkinson'?s?|wellbeing walk)\b",
    ),
]

# ------------------------------------------------------------------ personal-name scrubbing for service names
# "with <Firstname>" (a coach's first name) is removed unless the word is part of the organisation's own name
# or a known non-name word.
WITH_NAME_RE = re.compile(r",?\s*\bwith ([A-Z][a-z]+)\b(?!\s+[A-Z0-9])")
WITH_NAME_ALLOW = {"dementia", "parkinsons", "autism", "friends", "family", "music", "football", "us"}
# Personal names found by manual review of the 2026-12-04 snapshot that the rules above do not catch.
REVIEWED_PERSON_NAMES = ["Don Davis", "Andrea Franklin"]
TRACKING_PARAMS = re.compile(r"^(utm_.*|ltsid|fbclid|gclid|mc_[a-z]+)$", re.IGNORECASE)


def clean_website(url: str | None) -> str | None:
    """Drop tracking query parameters, and drop the whole URL when it names a person (an instructor profile)."""
    if not url or not url.strip():
        return None
    u = url.strip()
    low = re.sub(r"[^a-z]", "", u.lower())
    for person in REVIEWED_PERSON_NAMES:
        if re.sub(r"[^a-z]", "", person.lower()) in low:
            return None
    parts = urlsplit(u)
    query = [(k, v) for k, v in parse_qsl(parts.query, keep_blank_values=True) if not TRACKING_PARAMS.match(k)]
    return urlunsplit((parts.scheme, parts.netloc, parts.path, urlencode(query), "")) or None


def scrub_service_name(name: str | None, org_name: str | None, org_hidden: bool) -> str | None:
    if not name:
        return None
    s = name
    if org_hidden and org_name:
        # Remove the hidden organisation name and the "X presents:" / "X:" lead-in around it.
        pat = re.compile(
            r"\s*" + re.escape(org_name) + r"('s)?\s*(presents|invites you to)?\s*[:\-–]?\s*", re.IGNORECASE
        )
        s = pat.sub(" ", s)

    def _with(m: re.Match[str]) -> str:
        word = m.group(1)
        if word.lower() in WITH_NAME_ALLOW or (org_name and word.lower() in org_name.lower()):
            return m.group(0)
        return ""

    s = WITH_NAME_RE.sub(_with, s)
    for person in REVIEWED_PERSON_NAMES:
        s = re.sub(r"(?<![A-Za-z])" + re.escape(person) + r"(?![A-Za-z])", " ", s)
    s = re.sub(r"_\s+", " ", s)
    s = re.sub(r"^[\s_:\-–]+", "", s)
    s = re.sub(r"\s+([!?.,)])", r"\1", s)
    s = re.sub(r"\s{2,}", " ", s).strip()
    if s and s != name and s[0].islower():
        s = s[0].upper() + s[1:]
    return s or None


# ------------------------------------------------------------------ schedules
DAYS = ["MO", "TU", "WE", "TH", "FR", "SA", "SU"]
DAY_LABEL = dict(zip(DAYS, ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]))
ORDINAL = {"1": "1st", "2": "2nd", "3": "3rd", "4": "4th", "5": "5th", "-1": "last"}


def day_list(codes: list[str]) -> str:
    idx = sorted({DAYS.index(c) for c in codes if c in DAYS})
    runs: list[list[int]] = []
    for i in idx:
        if runs and i == runs[-1][-1] + 1:
            runs[-1].append(i)
        else:
            runs.append([i])
    parts = []
    for r in runs:
        if len(r) >= 3:
            parts.append(f"{DAY_LABEL[DAYS[r[0]]]}–{DAY_LABEL[DAYS[r[-1]]]}")
        else:
            parts.extend(DAY_LABEL[DAYS[i]] for i in r)
    return ", ".join(parts)


def weekday_of(dtstart: str | None) -> str | None:
    if not dtstart:
        return None
    try:
        return DAYS[dt.date.fromisoformat(dtstart[:10]).weekday()]
    except ValueError:
        return None


def schedule_text(r: dict) -> str | None:
    opens, closes = r["opens_at"], r["closes_at"]
    times = None
    if opens and not (opens == "00:00" and closes in (None, "00:00")):
        times = f"{opens}–{closes}" if closes and closes != opens else opens
    freq, interval = r["freq"], r["interval"] or 1
    byday = [d.strip() for d in (r["byday"] or "").split(",") if d.strip()]
    if freq == "WEEKLY":
        days = byday or ([weekday_of(r["dtstart"])] if weekday_of(r["dtstart"]) else [])
        lead = "Weekly" if interval == 1 else f"Every {interval} weeks"
        dl = day_list(days) if days else None
        if dl == "Mon–Sun" and interval == 1:
            text = "Daily"
        else:
            text = f"{lead}, {dl}" if dl else lead
    elif freq == "MONTHLY":
        lead = "Monthly" if interval == 1 else f"Every {interval} months"
        if byday:
            bits = []
            for d in byday:
                m = re.fullmatch(r"(-?\d)?([A-Z]{2})", d)
                if m and m.group(2) in DAY_LABEL:
                    bits.append(f"{ORDINAL.get(m.group(1) or '', '')} {DAY_LABEL[m.group(2)]}".strip())
            text = f"{lead}, {', '.join(bits)}" if bits else lead
        elif r["bymonthday"]:
            text = f"{lead}, day {r['bymonthday']}"
        else:
            text = lead
    elif freq == "DAILY":
        text = "Daily" if interval == 1 else f"Every {interval} days"
    elif freq:
        text = freq.capitalize()
    else:
        text = None
    out = " ".join(x for x in [text, times] if x)
    if not text and times:
        out = f"{times} (repeat pattern not stated)"
    if r["valid_from"] and r["valid_from"] > RETRIEVED:
        out = f"{out}, from {r['valid_from']}" if out else f"From {r['valid_from']}"
    if r["description"]:
        out = f"{out} ({r['description']})" if out else r["description"]
    return out or None


# ------------------------------------------------------------------ classification
def match_rules(text: str, rules: list[tuple[str, str]]) -> set[str]:
    return {tid for tid, pat in rules if re.search(pat, text)}


def earliest_rule(text: str, rules: list[tuple[str, str]]) -> set[str]:
    """The single term whose keyword appears first (long free text mentions many activities in passing)."""
    best: tuple[int, str] | None = None
    for tid, pat in rules:
        m = re.search(pat, text)
        if m and (best is None or (m.start(), tid) < best):
            best = (m.start(), tid)
    return {best[1]} if best else set()


def classify(name: str, org: str, description: str, min_age, max_age) -> tuple[list[str], str]:
    """Return (term ids, stage) where stage says which text gave the activity terms.

    Activity: every rule matching the session name; if none, the organisation name; if none, the single
    earliest match in the description. Multi-sport is a fallback within each stage."""
    terms: set[str] = set()
    stage = "none"
    for stage_name, text in (("name", name), ("organisation", org), ("description", description)):
        t = (text or "").lower()
        found = earliest_rule(t, ACTIVITY_RULES) if stage_name == "description" else match_rules(t, ACTIVITY_RULES)
        if not found and re.search(MULTI_SPORT_RULE, t):
            found = {"activity:multi-sport"}
        if found:
            terms |= found
            stage = stage_name
            break
    # Audience terms from the service name and the structured age range only (not descriptions).
    terms |= match_rules((name or "").lower(), AUDIENCE_RULES)
    if max_age is not None and max_age <= 18:
        terms.add("audience:children-young-people")
    if min_age is not None and min_age >= 50:
        terms.add("audience:older-adults")
    # A child term makes its parent redundant on the row.
    parents = {p for (tid, _, p) in TERMS if tid in terms and p}
    terms -= parents
    unknown = terms - TERM_IDS
    assert not unknown, unknown
    return sorted(terms), stage


# ------------------------------------------------------------------ main
def main() -> None:
    con = duckdb.connect()
    con.execute("SET threads=2")
    con.execute("SET memory_limit='2GB'")

    def rel(name: str) -> str:
        return f"read_parquet('{STAGED / (name + '.parquet')}')"

    rows = con.execute(
        f"""
        SELECT s.id AS service_id, s.name AS service_name, s.description, s.url, s.minimum_age, s.maximum_age,
               s.organisation_name AS svc_org_name, s.organisation_name_may_identify_individual AS svc_org_flag,
               o.name AS org_name, o.website AS org_website, o.name_may_identify_individual AS org_flag,
               sal.id AS sal_id, l.latitude, l.longitude, l.borough_code
        FROM {rel('services')} s
        JOIN {rel('service_at_location')} sal ON sal.service_id = s.id AND sal.publication_status = 'public'
        JOIN (SELECT * EXCLUDE (geometry) FROM {rel('locations')}) l
          ON l.id = sal.location_id AND l.publication_status = 'public'
        LEFT JOIN {rel('organisations')} o ON o.id = s.organization_id AND o.publication_status = 'public'
        WHERE s.publication_status = 'public' AND s.source = 'opensessions' AND s.status = 'active'
        ORDER BY s.id, sal.id
        """
    ).fetchall()
    cols = [
        "service_id", "service_name", "description", "url", "minimum_age", "maximum_age", "svc_org_name",
        "svc_org_flag", "org_name", "org_website", "org_flag", "sal_id", "latitude", "longitude", "borough_code",
    ]
    recs = [dict(zip(cols, r)) for r in rows]

    sched_rows = con.execute(
        f"""
        SELECT service_at_location_id, service_id, valid_from, valid_to, dtstart, freq, interval, byday, bymonthday,
               opens_at, closes_at, description
        FROM {rel('schedules')}
        WHERE publication_status = 'public'
        ORDER BY service_at_location_id, dtstart, opens_at, id
        """
    ).fetchall()
    sched_cols = [
        "sal_id", "service_id", "valid_from", "valid_to", "dtstart", "freq", "interval", "byday", "bymonthday",
        "opens_at", "closes_at", "description",
    ]
    sched_by_sal: dict[str, list[dict]] = {}
    sched_by_svc: dict[str, list[dict]] = {}
    for r in sched_rows:
        d = dict(zip(sched_cols, r))
        if d["sal_id"]:
            sched_by_sal.setdefault(d["sal_id"], []).append(d)
        else:
            sched_by_svc.setdefault(d["service_id"], []).append(d)

    n_excluded = con.execute(
        f"SELECT count(*) FROM {rel('services')} WHERE publication_status <> 'public'"
    ).fetchone()[0]

    out_rows = []
    report = []
    stage_counts: dict[str, int] = {}
    hidden_orgs = 0
    for r in recs:
        org_name = r["org_name"] if r["org_name"] is not None else r["svc_org_name"]
        org_flag = bool(r["org_flag"]) or bool(r["svc_org_flag"])
        if org_name and "[email removed]" in org_name:
            org_flag = True
        hidden_orgs += org_flag
        lat, lng = r["latitude"], r["longitude"]
        if lat is None or lng is None:
            lat = lng = None
        else:
            lat, lng = round(float(lat), 5), round(float(lng), 5)
        name = scrub_service_name(r["service_name"], org_name, org_flag)
        terms, stage = classify(
            name or "",
            "" if (org_name and "[email removed]" in org_name) else (org_name or ""),
            r["description"] or "",
            r["minimum_age"],
            r["maximum_age"],
        )
        stage_counts[stage] = stage_counts.get(stage, 0) + 1
        scheds = sched_by_sal.get(r["sal_id"]) or sched_by_svc.get(r["service_id"]) or []
        texts = [t for t in (schedule_text(s) for s in scheds) if t]
        summary = "; ".join(dict.fromkeys(texts)) or None
        out_rows.append(
            [
                r["service_id"],
                name,
                None if org_flag else org_name,
                None if org_flag else clean_website(r["org_website"]),
                lat,
                lng,
                r["borough_code"],
                terms,
                summary,
                r["url"] or None,
            ]
        )
        if REPORT:
            report.append((stage, terms, r["service_name"], name, org_name, (r["description"] or "")[:160]))

    out_rows.sort(key=lambda x: (x[0], x[4] if x[4] is not None else 0, x[5] if x[5] is not None else 0))
    ids = [x[0] for x in out_rows]
    assert len(ids) == len(set(ids)), "one row per service expected for Open Sessions"

    counts: dict[str, int] = {}
    parent_of = {tid: p for (tid, _, p) in TERMS}
    for row in out_rows:
        seen: set[str] = set()
        for t in row[7]:
            while t and t not in seen:
                seen.add(t)
                t = parent_of[t]
        for t in seen:
            counts[t] = counts.get(t, 0) + 1

    services_doc = {
        "schema": "place-services/1",
        "source_ids": ["opensessions-oruk"],
        "retrieved_at": RETRIEVED,
        "count": len(out_rows),
        "columns": COLUMNS,
        "rows": out_rows,
        "caveats": [
            "Open Sessions lists physical activity sessions (sport, dance, walking and similar), not a general "
            "directory of services.",
            "Connected Kingston and Hounslow Connect listings are not included: they have no open licence.",
            "Organisation names that may be a person's name are hidden (null), as are their websites.",
            "taxonomy_terms are derived by keyword rules (session name, then organisation name, then description) "
            "and the source's age range; they are not supplied by the source. See taxonomy.json.",
            "schedule_summary is built from the recurrence rule as published; a few rules look like data-entry "
            "errors (for example every 7 weeks on every day).",
            "lat/lng is the session venue, rounded to 5 decimal places.",
        ],
    }
    taxonomy_doc = {
        "schema": "place-services-taxonomy/1",
        "vocabularies": {
            "activity": "Activity type, derived by keyword rules on the session name, then the organisation name, "
            "then the session description (first stage that matches).",
            "audience": "Who the session is for, derived by keyword rules on the session name and from the "
            "source's minimum_age (>= 50: older adults) and maximum_age (<= 18: children and young people).",
        },
        "method": "Derived by scripts/place/export_services.py. Open Sessions supplies no usable taxonomy. A row "
        "carries the most specific matching term; n_services counts rows with the term or any of its children.",
        "columns": ["id", "term", "parent_id", "vocabulary", "n_services"],
        "rows": [[tid, term, parent, tid.split(":", 1)[0], counts.get(tid, 0)] for (tid, term, parent) in TERMS],
    }
    provenance = [
        {
            "source_id": "opensessions-oruk",
            "title": "Open Sessions: Open Referral UK services feed (London sessions)",
            "publisher": "Open Sessions (opensessions.io)",
            "source_url": "https://opensessions.io/api/rpde/OpenReferralFeed/services",
            "licence": "CC-BY-4.0",
            "licence_url": "https://creativecommons.org/licenses/by/4.0/",
            "attribution": "Contains data from Open Sessions (opensessions.io), licensed under CC BY 4.0",
            "retrieved_at": RETRIEVED,
            "as_of": RETRIEVED,
            "period": f"Active sessions listed on {RETRIEVED}",
            "resolution": "point (session venue)",
            "method": (
                f"Read the national Open Referral UK feed ({len(out_rows)} active London sessions of 1,715 records) "
                "and kept sessions whose venue falls in a London borough (point in polygon, ONS LAD Dec 2021 BGC). "
                "One row per session at its venue; coordinates rounded to 5 decimal places. Contacts, emails, "
                "phones, descriptions and venue names are not exported. Organisation names the staging step flagged "
                "as possibly a person's name are hidden with their website and removed from session names; "
                "'with <first name>' and reviewed personal names are removed from session names and websites; "
                "tracking parameters are removed from websites. Activity and audience terms are derived by "
                f"keyword rules (taxonomy.json). {n_excluded} Connected Kingston and Hounslow Connect services were "
                "excluded because they have no open licence."
            ),
            "evidence_type": "directory_listing",
        },
        {
            "source_id": "ons-lad-2021-bgc",
            "title": "Local Authority Districts (December 2021) Boundaries UK BGC",
            "publisher": "Office for National Statistics (Open Geography Portal)",
            "source_url": "https://services1.arcgis.com/ESMARspQHYMw9BZ9/arcgis/rest/services/"
            "Local_Authority_Districts_December_2021_UK_BGC_2022/FeatureServer/0",
            "licence": "OGL-UK-3.0",
            "licence_url": "https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/",
            "attribution": "Source: Office for National Statistics licensed under the Open Government Licence v.3.0. "
            "Contains OS data © Crown copyright and database right 2021.",
            "retrieved_at": RETRIEVED,
            "as_of": "2025-08-11",
            "period": "Boundaries as at 31 December 2021",
            "resolution": "borough",
            "method": "borough_code is the London borough whose polygon contains the venue; a venue in the tidal "
            "Thames gap between polygons gets the nearest borough.",
            "evidence_type": "reference_geography",
        },
    ]

    OUT.mkdir(parents=True, exist_ok=True)
    written = {}
    for fname, doc in (
        ("services.json", services_doc),
        ("taxonomy.json", taxonomy_doc),
        ("provenance.json", provenance),
    ):
        text = json.dumps(doc, ensure_ascii=False, separators=(",", ":"), sort_keys=True) + "\n"
        data = text.encode("utf-8")
        assert len(data) < MAX_FILE_BYTES, f"{fname} is {len(data)} bytes"
        (OUT / fname).write_bytes(data)
        written[fname] = len(data)

    print(f"services: {len(out_rows)} rows ({hidden_orgs} with hidden organisation name), excluded internal: {n_excluded}")
    print(f"activity stage: {dict(sorted(stage_counts.items()))}")
    for fname, n in written.items():
        print(f"  {OUT.relative_to(REPO) / fname}: {n:,} bytes")
    if REPORT:
        for stage, terms, raw, name, org, desc in sorted(report, key=lambda x: (x[0], x[2] or "")):
            print(f"[{stage}] {terms} | {raw!r} -> {name!r} | org={org!r} | {desc!r}", file=sys.stderr)


if __name__ == "__main__":
    main()
