# Place Intelligence for Steward Kit

## Problem Statement

A charity manager or trustee in London wants to understand the place they work in: who else operates there, what the community looks like, where needs are concentrated, what services and community assets already exist, who funds similar work, and how organisations are connected. Today Steward Kit's Peers module answers a narrow version of this: it matches one charity against 21 hand-picked seed organisations by tag, distance and income, and it has no map, no area statistics, no services, no assets and no funding or governance relationships.

The information exists, but it is scattered across the Charity Commission register, ONS geography, Census 2021, DWP, DESNZ, MHCLG, OHID, 360Giving, Open Referral UK service directories, schools and NHS registers, OpenStreetMap and more. Each source uses its own identifiers, classifications and geographic levels. A small charity with no data team cannot join these up, and naive joins mislead: a registered address is not a service location, a big HQ in Westminster is not local provision, and two trustees with the same name are not necessarily the same person.

## Solution

Place intelligence is added **inside the existing Charity Peer Finder workspace** on `/` (upstream `c7c717e`), not as a separate route. It covers all 33 London boroughs. The existing Leaflet `PeerMap` gains Place layers, and a Place panel sits beside the matched-peers list, with three modes and the existing charity detail views:

- **Around me**: search a postcode or place name and see charities (registered addresses, clearly labelled as such), real service locations from Open Referral UK feeds, and community assets (schools, GP practices, libraries, community centres, places of worship, sports facilities, transport stops) nearby, with filters.
- **Needs vs provision**: pick a need indicator and see it as a choropleth at its native geographic resolution (LSOA, ward, MSOA or borough), with borough summaries when zoomed out. Compare it with relevant provision at borough level, where provision comes from Open Referral UK services where a borough publishes a feed and from the charities' self-declared areas of operation otherwise.
- **Expansion candidates**: pick a need indicator and an activity area and see a bivariate map (need × relevant provision) and a scatter plot of areas, so a charity can spot areas worth investigating further. There is no composite score and no ranking; each candidate shows only raw values and sources.
- **Charity drawer**: click any charity to see its profile, its UK-CAT tags, its Open Referral UK services, its declared operating areas, and its first- and second-degree network (shared trustees as counts only, common funders from 360Giving), drawn as a graph and as lines on the map.

Every layer shows where its data came from, when, at what resolution, under what licence, and what kind of evidence it is (administrative count, survey estimate, modelled estimate, composite index). Every map view has an equivalent accessible table. Map state lives in the URL so views can be shared.

Later phases add a natural-language query and "explain this area" layer that only narrates numbers the pipeline already computed, and first-party data: charities claim their profile through a magic link, correct their operating areas, state resources offered and needed, confirm or reject inferred relationships, and consent to introductions.

No new hosted database. Lookups that depend on user input call public APIs directly from the Worker; bulk-only sources are processed by a reproducible pipeline into the app's existing D1 (tables) and R2/static assets (map layers).

## User Stories

### Finding my place

1. As a charity manager, I want Place layers and a Place panel inside the Peer Finder workspace I already use, so that place context sits next to my peer matches.
2. As a charity manager, I want to type a postcode or place name and have the map fly there, so that I can start from where my charity works.
3. As a charity manager, I want location access to be optional and off by default, so that I am not asked for my location just to browse.
4. As a charity manager, I want the map to show London borough boundaries when zoomed out and LSOA boundaries when zoomed in, so that I see the right level of detail for the zoom.
5. As a charity manager, I want to click any area and see its name, code and key figures, so that I can learn about a specific neighbourhood.
6. As a charity manager, I want a light, calm map style consistent with the rest of Steward Kit, so that the module feels part of the same tool.

### Around me

7. As a charity manager, I want to see charities registered near a location, so that I know who else is around.
8. As a charity manager, I want charity points to be labelled as registered addresses, so that I do not mistake a head office for a place where services are delivered.
9. As a charity manager, I want charity points to cluster when zoomed out, so that tens of thousands of London charities remain readable.
10. As a charity manager, I want to filter charities by UK-CAT activity tag, so that I only see organisations working on things relevant to me.
11. As a charity manager, I want to filter charities by income band, so that I can find organisations of a comparable size.
12. As a charity manager, I want national charities that declare they operate throughout England and Wales hidden by default and available behind a toggle, so that local provision is not drowned out by national HQs.
13. As a charity manager, I want to see actual service locations from Open Referral UK directories as a separate layer, so that I can see where help is delivered, not just where organisations are registered.
14. As a charity manager, I want to see a service's coverage area drawn on the map when it is published, so that I understand who a service is for geographically.
15. As a charity manager, I want to see schools, GP practices and health facilities, libraries, community centres, places of worship, sports facilities and public transport stops as toggleable layers, so that I can see community assets beyond registered charities.
16. As a charity manager, I want each asset to be described as existing, not as available for partnership, so that I am not misled into assuming a venue or institution will collaborate.
17. As a charity manager, I want to see who operates an asset separately from the asset itself where that is known, so that I know which organisation to approach.

### Needs vs provision

18. As a charity manager, I want to choose a need indicator from a list, so that I can see how a particular circumstance is distributed across London.
19. As a charity manager, I want Census 2021 indicators (aged 65+, bad or very bad health, disability, unpaid care, no car or van, social rented housing, unemployment, no qualifications, main language not English) at LSOA level, so that I see fine-grained patterns.
20. As a charity manager, I want DWP benefit claimant indicators (Universal Credit, PIP), so that I can see economic hardship from administrative records.
21. As a charity manager, I want children in low-income families, homelessness and temporary accommodation, fuel poverty and selected public-health indicators, so that I can explore the needs most relevant to my cause.
22. As a charity manager, I want each indicator shown at the resolution its source publishes, so that I am not shown false precision from data disaggregated by the tool.
23. As a charity manager, I want IMD 2025 available as a separate layer labelled as a composite index with a link to its methodology, so that I can use it for context without mistaking it for a direct measure.
24. As a charity manager, I want every indicator labelled as an administrative count, survey estimate, modelled estimate or composite, so that I know how much weight to give it.
25. As a charity manager, I want to see the numerator, denominator and period for each value, so that I can judge rates properly.
26. As a charity manager, I want suppressed or missing values shown differently from zero, so that I do not read a data gap as an absence of need.
27. As a charity manager, I want a legend with a colourblind-safe sequential scale on every choropleth, so that I can read values accurately.
28. As a charity manager, I want borough-level summaries of each indicator when zoomed out, so that I can compare boroughs at a glance.
29. As a charity manager, I want to see relevant provision per borough next to the chosen need, so that I can compare where need is high against what is recorded as available.
30. As a charity manager, I want provision for a borough to use Open Referral UK services when the borough publishes a feed, so that the comparison uses real service data where it exists.
31. As a charity manager, I want provision for boroughs without a feed to fall back to charities that declare they operate in that borough, so that every borough still has a provision figure.
32. As a charity manager, I want each borough to show which provision source it uses, so that I can tell where the comparison is stronger or weaker.
33. As a charity manager, I want the mapping between need indicators and relevant UK-CAT activity tags to be visible in the interface, so that I can see and challenge how "relevant provision" was decided.
34. As a charity manager, I want the tool never to compute an LSOA-level gap from registered addresses, so that I am not shown a misleading gap caused by head offices clustering in central London.
35. As a charity manager, I want wording that calls areas "worth investigating further" rather than "unmet need", so that the tool does not overclaim from statistical patterns.

### Expansion candidates

36. As a charity planning to expand, I want to pick a need indicator and my activity area and see a bivariate map of need against relevant provision, so that I can see both dimensions together.
37. As a charity planning to expand, I want a scatter plot with one point per area (need on one axis, provision on the other), so that I can spot high-need, low-provision areas and click through to them.
38. As a charity planning to expand, I want each candidate area to show its raw values and sources rather than a score or rank, so that I make my own judgement from the evidence.
39. As a charity planning to expand, I want to see the charities and services already operating in a candidate area, so that I can look for delivery partners instead of duplicating provision.
40. As a charity planning to expand, I want a 3×3 bivariate legend with plain-language labels, so that I can read the bivariate colours without training.

### Charity profile and services

41. As a charity manager, I want to click a charity and open a drawer with its name, number, income, description and register link, so that I can learn about it without leaving the map.
42. As a charity manager, I want to see the charity's UK-CAT tags in the drawer, so that I understand what it works on in a standard vocabulary.
43. As a charity manager, I want to see the areas a charity declares it operates in, so that I understand its reach beyond its registered address.
44. As a charity manager, I want to see the Open Referral UK services a charity runs, with eligibility, locations and coverage, so that I understand what it actually provides.
45. As a charity manager, I want services matched to a charity by name only to carry a visible confidence label and not to be silently merged, so that uncertain matches are not presented as fact.
46. As a charity manager, I want to see where two charities offer complementary services to the same area (for example debt advice and food support), so that I can find collaboration opportunities beyond similarity.

### Network

47. As a charity manager, I want to see which charities share trustees with a given charity, shown as a count of shared trustees, so that I can find existing governance connections.
48. As a trustee, I want trustee names never shown or searchable in the tool, so that individuals' personal data is minimised.
49. As a charity manager, I want shared trustees identified by a register-issued trustee ID (CharityBase trustee id) rather than by name, so that two different people with the same name are not treated as one.
50. As a charity manager, I want to see the funders that have given grants to a charity, with grant counts, amounts and year range, so that I can see its funding relationships.
51. As a charity manager, I want to see which other charities share funders with a given charity, so that I can find organisations with experience of similar funding and potential co-applicants.
52. As a charity manager, I want grants from the last five years shown by default, with a control to widen or narrow the period, so that I see current relationships first but can explore history.
53. As a charity manager, I want trustee relationships described as current appointments on the extract date, so that I do not confuse present and past governance.
54. As a charity manager, I want first- and second-degree connections drawn as a graph in the drawer, so that I can see the shape of a charity's network.
55. As a charity manager, I want connected charities also drawn as lines on the map, so that I can see the geography of the network.
56. As a charity manager, I want every network edge labelled as a documented relationship with its source, and a clear statement that it does not imply trust, endorsement, acquaintance or access to funding, so that I do not misuse the network.
57. As a charity manager, I want documented, calculated and inferred relationships visually distinct, so that I always know which is which.

### Sharing, accessibility and transparency

58. As a charity manager, I want the current mode, indicator, selected area or charity, map position and network period encoded in the URL, so that I can send a colleague a link to exactly what I am looking at.
59. As a charity manager, I want shared URLs to contain no personal data and at most the outward part of a postcode, so that sharing a link does not leak where I live.
60. As a screen-reader or keyboard user, I want every map mode to have an equivalent sortable table, so that I can use the module without the map.
61. As an analyst, I want to export the current table as CSV, so that I can take the figures into my own work.
62. As a charity manager, I want a Data sources & licences page listing every layer's source, publisher, date, resolution, licence and attribution, so that I can trust and cite what I see.
63. As a data publisher, I want my licence and attribution respected, and my data excluded where redistribution is not permitted, so that the tool uses open data lawfully.
64. As a charity manager, I want each layer to show when its data was last refreshed, so that I know how current it is.
65. As a charity manager on a slow connection, I want the map and graph libraries loaded only on the Place page, so that the other modules stay fast.

### Natural-language and explanation (later phase)

66. As a charity manager, I want to type a request such as "small charities in East London working on loneliness among older people" and have it turned into map filters, so that I can search without learning the controls.
67. As a charity manager, I want to see the structured filters the request was translated into, and edit them, so that I can check and correct the interpretation.
68. As a charity manager, I want to click an area and get a short plain-English explanation where every sentence cites a computed figure and its source, so that I can understand an area quickly without the tool inventing numbers.
69. As a charity manager, I want the explanation to list data limitations and things to verify locally, so that I treat it as a starting point.

### First-party data (later phase)

70. As a charity administrator, I want to claim my charity's profile via a magic link sent to an email address, so that I can contribute information without a password.
71. As a charity administrator, I want to draw or select the areas where we actually deliver services, so that the map stops relying on our registered address.
72. As a charity administrator, I want to record resources we can offer and resources we need, so that complementary organisations can find us.
73. As a charity administrator, I want to state our partnership interests and expansion intentions, so that strategic alignment can be considered.
74. As a charity administrator, I want to confirm or reject relationships the tool has inferred about us, so that our network is accurate.
75. As a charity administrator, I want to opt in to receiving introduction requests, so that other organisations can approach us with our consent.
76. As a charity administrator, I want every change I make recorded with who changed it and when, so that edits are accountable.
77. As a charity manager, I want first-party information marked as self-declared, so that I can tell it apart from register and statistical data.

### Data pipeline and maintenance

78. As a maintainer, I want a single documented command to download every source and rebuild all published data, so that the data can be reproduced from scratch.
79. As a maintainer, I want raw downloads kept out of git and outputs committed as static files, so that the repository stays reviewable and the app needs no database for public data.
80. As a maintainer, I want every published layer to carry provenance metadata (source, URL, publication and collection date, observation period, resolution, boundary version, licence, method, evidence type, suppression status), so that the app can display it and audits are possible.
81. As a maintainer, I want every output validated against a schema before publication, so that broken data never reaches the site.
82. As a maintainer, I want validation to enforce that missing is distinct from zero, rates keep their denominators, proportions lie between 0 and 1, grants are not double-counted, and incompatible geographies are not combined, so that the data-quality rules in the requirements are enforced automatically.
83. As a maintainer, I want all charity data to enter through one normalised organisations input, so that the CharityBase source can later be replaced by the team's cleaned master charity list without touching the rest of the pipeline.
84. As a maintainer, I want boundary computation separated from output formatting, so that London GeoJSON can later be swapped for England-wide vector tiles without rewriting the analysis.
85. As a maintainer, I want each published file kept under about 5 MB, so that it loads quickly and fits the Workers static-asset limits.
86. As a maintainer, I want a scheduled job that reruns the pipeline monthly and opens a pull request with the data changes, so that refreshed data is reviewed by a human before it deploys.
87. As a maintainer, I want API keys for sources such as CharityBase read only from local environment files that are never committed, so that secrets stay out of the public repository.

### Integration with Peers

88. As the Peers maintainer, I want a shared place-data module I can call for charity lookup, tags, operating areas and services, so that I can upgrade peer matching from the 21-record seed to London-wide data when I choose.
89. As the Peers maintainer, I want my files left untouched by the Place work, so that our changes do not conflict.
90. As a charity manager, I want a "See on the map" link from Peers results to the Place module, so that I can move from a peer list to its geography.

## Implementation Decisions

### Scope and sequencing

- Pilot geography is all 33 London boroughs. Boundaries are ONS LSOA 2021 (generalised, simplified, coordinates rounded to five decimals) with London borough boundaries as the summary layer. Ward and MSOA boundaries are included only where an indicator is published at that level.
- Work is delivered in dependency order, each layer complete with provenance, validation and tests before the next:
  1. Data foundation + **Around me**
  2. **Needs vs provision**
  3. **Network** (shared trustees, common funders)
  4. **Expansion candidates**
  5. Natural-language query and area explanation
  6. First-party data
- Work happens on one branch (`place-intelligence`) on a fork of the upstream repository, because the contributor has read-only access upstream. Each layer goes upstream as its own pull request, merged before the next is opened, because merging to `main` deploys with live secrets.

### Architecture

- **APIs first.** Sources with public APIs are called on demand from the Worker, with responses cached in D1: postcodes.io, **OpenCharities JSON API (primary charity source, already used by the workspace)**, CharityBase and Find that Charity as fallbacks for missing fields, Open Referral UK and other service directories, OHID Fingertips, Nomis, ONS Open Geography feature services, OSM Overpass, NHS ODS, CQC. Historical grants are not fetched by Place: they come from the funder module's D1 grant library (see Grants below). No relevant MCP servers exist for these sources (checked 2026-12-04).
- **Bulk-only sources** (GeoDS Unified Census, Overture Places GeoParquet read remotely from S3, GIAS, IMD, UK-CAT, and the Charity Commission trustee and area-of-operation extracts only where OpenCharities and CharityBase lack those fields) are processed by a Python pipeline (uv, DuckDB with the spatial extension, Polars, Pandera). DuckDB is an embedded file database, so nothing is hosted. Raw downloads are temporary and gitignored.
- Spatial work (point-in-polygon, aggregation to borough, service-area intersection) runs in DuckDB spatial inside the pipeline, not in the browser or the Worker. There is no ad-hoc spatial query on user-drawn shapes.
- Outputs go only to bindings the hack-day app already provides: tables to **D1**, large map layers (GeoJSON or PMTiles) to **R2** or static assets. Writes to D1/R2 happen through GitHub Actions, since the contributor has no Cloudflare account access.
- D1 tables follow the funder module's grant-library pattern: the pipeline builds a snapshot, an importer creates versioned `place_*` tables, and a `place_meta` table holds the active pointer, switched only after counts are verified. Place's importer never touches other modules' tables. Locally it writes to `wrangler` D1 emulation.
- The pipeline separates computation from export, so GeoJSON can later become PMTiles without changing the analysis.
- D1 also holds first-party data (phase 6), with an audit trail on every write. Magic-link sign-in uses the existing EMAIL binding.
- A new place-data module provides a single query interface over the published data, and it works in both the browser and the Worker. Operations it exposes:
  - list areas at a resolution;
  - get indicator values for an area or resolution;
  - get borough provision for an indicator, with its provision source;
  - search charities near a point with filters;
  - get a charity profile with tags, operating areas and services;
  - get a charity's network for a period;
  - get expansion candidates for an indicator and activity.

  Both the Place page and, optionally, Peers call this interface. It is pure: data in, results out, and loading is separate.
- The existing **Leaflet** map (`PeerMap`, with its modern/OSM basemaps and region presets) is extended with Place layers: GeoJSON boundaries and choropleths, clustered asset and service points. No MapLibre. Network views reuse the existing `TrusteeChart` pattern; Cytoscape.js is added only if funder networks need it. Place code loads lazily inside the workspace.
- The LLM layer (phase 5) uses the existing OpenRouter helper. The LLM only translates natural language into the module's structured filters and writes explanations from figures the module returns. It never computes numbers. The translated filters are shown to and editable by the user.

### Data model (published outputs)

- **Organisations**: one normalised table shaped after the requirements' Organisation entity:
  - identifier and register number;
  - name, status and description;
  - latest income and income band;
  - registered postcode and coordinates (labelled as registered address);
  - UK-CAT tags;
  - declared operating areas, including a national flag;
  - provenance fields.

  Its input is the **OpenCharities** JSON API (opencharities.uk), the same source the workspace already uses (profile, income, lat/lng, trustees), filtered to charities linked to London. CharityBase is a fallback for missing fields, then the Charity Commission public extract. Each record keeps its source and as-of date.
- **Geographic areas**: GSS code, name, geography type, boundary version and geometry.
- **Indicator observations**: one record per area, indicator and period, with:
  - numerator, denominator and value;
  - resolution and evidence type;
  - suppression/missing flag;
  - source reference.

  Indicator metadata records the source, method, licence and the relevant UK-CAT tags.
- **Need ↔ activity mapping**: a small, human-authored table linking each need indicator to the UK-CAT tags that count as relevant provision. It is published and shown in the UI.
- **Services** (Open Referral UK): service, provider, matched organisation identifier with match method and confidence, eligibility, locations, service areas, source feed and retrieval date.
- **Community assets**: asset type, location, operator where known, source, and licence. **Overture Maps Places (GeoParquet) is the primary source**; OpenStreetMap supplements it (libraries, community centres, places of worship, public spaces), deduplicated against Overture by proximity and name with match confidence kept. Also NHS ODS, DfE GIAS, Sport England Active Places, Keep It in the Community (community-owned assets), and NaPTAN.
- **Registered care services**: Care Quality Commission locations as a service-provision layer.
- **Borough provision**: per borough, indicator and activity: relevant provision count, the provision source used (Open Referral UK or declared area of operation), and whether national charities are excluded.
- **Relationships**: source, target, type (shared trustees, grant award, common funder, service complementarity), weight (shared-trustee count; grant count, total amount and year range), status (documented, calculated or inferred), and evidence references. Shared-trustee edge counts reuse the workspace's existing trustees data (see Network); Place publishes counts only and shows no trustee names or IDs.
- **Grants**: read from the funder module's D1 grant library (London GrantNav export, built and refreshed weekly on branch `feat/funder-data-updates`; recipient IDs are `GB-CHC-…`, the same form as workspace charity IDs). Place reads it and never writes it. Common-funder work (tickets 15 and 32) waits for that branch to merge.

### Need indicators

- Population base: **GeoDS Unified UK Census** (harmonised variables, CSV/Parquet), restricted to London output geographies. Where it lacks a needed variable, fall back to the Nomis Census 2021 tables below. ONS Explore Local Statistics adds updated local context.
- DfE Explore Education Statistics (SEND, attendance, disadvantage), Nomis labour market, and the Community and Engagement Survey (loneliness, belonging, volunteering; survey estimates at their published geography).
- Local Joint Strategic Needs Assessments for the London boroughs, held as cited documents, not numeric layers.
- Supplementary composites (Community Needs Index, Social Capital Score, AHAH) are out of scope.
- Census 2021 at LSOA (fallback set):
  - TS007 aged 65+
  - TS037 bad or very bad health
  - TS038 disability
  - TS039 unpaid care
  - TS045 no car or van
  - TS054 social rented
  - TS066 unemployed
  - TS067 no qualifications
  - TS024 main language not English
- IMD 2025 at LSOA, as a separate layer labelled as a composite.
- DESNZ fuel poverty at LSOA.
- DWP Stat-Xplore (Universal Credit, PIP) is skipped for now.
- DWP Children in Low Income Families at ward and local-authority level.
- MHCLG homelessness and temporary accommodation at local-authority level.
- Selected OHID Fingertips indicators at MSOA or local-authority level.
- Each indicator is displayed only at its native resolution. Borough summaries are recomputed from numerators and denominators, never averaged from rates.

### Provision method

- Registered addresses are displayed as points and are never used to compute rates or gaps.
- The needs-vs-provision comparison is made at borough level only. LSOA level shows need only.
- Borough provision uses Open Referral UK services where a borough publishes a usable feed, and otherwise counts charities whose declared area of operation includes the borough. Charities declaring national coverage are excluded by default.

### Open Referral UK roles

- Open Referral UK has five roles:
  1. primary provision source where a feed exists;
  2. service locations layer;
  3. services in the charity drawer;
  4. service-area polygons;
  5. evidence of service complementarity.
- Services are linked to charities by organisation identifier where present. Name-only matches carry a confidence value and are never silently merged.
- Feed inventory (2026-12-04): **no London borough, GLA or London NHS body publishes a live open ORUK feed (0 of 33).** The only live ORUK feed with London content is London Sport's Open Sessions (HSDS-UK 3.0, CC BY 4.0, about 543 London physical-activity sessions, no organisation identifiers, organisation ids regenerated on every request, unreliable `total_items` and dates). Connected Kingston and Hounslow Connect publish open service directories in their own JSON format.
- Decision: the ORUK service schema is the **internal format** for all service data. Open Sessions, Connected Kingston, Hounslow Connect and CQC registered locations are normalised into it. Links to charities are name/website matches with stored confidence, never identifier matches. Connected Kingston and Hounslow Connect state no open data licence, so they are used for internal analysis only and stay out of published layers and the interface until the councils agree. Public borough provision uses Open Sessions and CQC where relevant and falls back to declared areas of operation elsewhere.

### Development data

- Local development uses a DuckDB file and `wrangler dev` with local D1/R2 emulation. No Postgres or PostGIS is installed or hosted.

### Expansion candidates

- A bivariate 3×3 classification of need (chosen indicator) against relevant provision (chosen activity) per borough, with a matching scatter plot. Class breaks are tertiles across London, stated in the legend.
- There is no composite score, weighting or ranking. Each candidate lists its raw values and sources, and is worded as "worth investigating further".

### Social capital and funding context

- NAVCA local infrastructure members for London (e.g. borough CVSs) and local VCSE directories, as network hubs on the map and in the network.
- UK Community Foundations (London's community foundations) as local funders.
- Current funding opportunities are covered by the funder module (reviewed programme catalogue and live discovery on `/funders`); Place does not rebuild them. Local infrastructure and community foundation work waits for that module to merge.

### Network

- Shared trustees are **already built upstream** (`TrusteeChart`, name-normalised matching from OpenCharities, names displayed). Place does not rebuild them. The spec's concerns (ID-based matching where an ID exists, minimising displayed names) are raised with the team as a separate issue. Grants default to the last five years, with an adjustable period.
- The drawer shows first- and second-degree connections. Edges carry their status and evidence.
- Fixed copy states that connections do not imply trust, endorsement, acquaintance or preferential access to funding.

### Interface

- **Placement**: inside the existing workspace on `/`, as map layers plus a Place panel, following the workspace's current styles and settings. The interface is in English.
- **Colour**: colourblind-safe sequential palettes for choropleths and a 3×3 bivariate palette, each with a legend.
- **Charity points**: clustered at low zoom.
- **Filters**: UK-CAT tag, income band, and national charities (shown or hidden).
- **Search**: postcode and place search via postcodes.io. Browser geolocation is opt-in only.
- **URL state**: the URL query string holds the mode, indicator, activity, selected area or charity, map centre and zoom, and network period. It never holds personal data, and postcodes are reduced to their outward part.
- **Tables**: each mode has an equivalent sortable table with CSV export.
- **Sources page**: a Data sources & licences page lists every layer. Data whose licence does not permit redistribution is not published.

### Operations

- The pipeline is run manually at first, with a documented command. A later scheduled GitHub Action reruns it monthly and opens a pull request with the data diff. Worker cron triggers are not used.
- Secrets (API keys such as the CharityBase key, and the existing OpenRouter key) are read only from gitignored local environment files or the hack-day project environment.

### Peers

- The Peers module and its files are not modified by this work.
- The shared place-data module is offered to the Peers maintainer through a note in the pull request. Peers gets only a "See on the map" link, added with the maintainer's agreement.

## Testing Decisions

A good test exercises external behaviour through a public seam: given inputs, assert the outputs a user or a downstream consumer would see. Tests do not reach into intermediate pipeline steps, private helpers or rendering internals, so the implementation can change freely underneath them.

The repository has no tests today, so there is no prior art. Each seam introduces its own minimal harness.

The plan uses three seams, from highest to lowest:

1. **Workspace, end-to-end (Playwright).** A smoke suite opens the workspace with Place layers enabled and checks the following, against the real built app and committed fixture data:
   - the map and legend render;
   - each mode switches;
   - clicking an area shows its values and provenance;
   - the table view lists the same values;
   - a shared URL restores the same view.

   This is the only UI seam.
2. **Place-data module (Vitest).** All query behaviour is tested through the module's public interface using small fixture datasets:
   - nearby search and filters;
   - national-charity exclusion;
   - borough provision with the correct source fallback;
   - borough summaries recomputed from numerators and denominators (never averaged rates);
   - missing values kept distinct from zero;
   - bivariate classification and tertile breaks;
   - network degree, period filtering and edge status;
   - confidence labels on name-matched services;
   - URL state round-trip.

   This seam covers most of the logic.
3. **Published data contract (Pandera, run by the pipeline).** Every output file is validated against its schema before publication:
   - required provenance fields;
   - unique identifiers;
   - proportions within 0–1;
   - denominators present for rates;
   - missing distinct from zero;
   - grants deduplicated;
   - one resolution per indicator;
   - no trustee names or IDs in any output;
   - file size under the limit.

   A small end-to-end pipeline run on fixture raw inputs must produce outputs that pass these schemas. Individual transforms are not unit-tested.

The existing type check (`pnpm check`) stays required. The Vitest and Playwright suites are added to the scripts, and the pipeline's validation step must pass before outputs are written.

## Out of Scope

- Geographies outside London. England-wide scale is designed for (the export step is swappable) but not built.
- Composite partnership scores, rankings, predictive impact modelling or any claim that a statistical pattern establishes unmet need.
- Displaying, searching or profiling individual trustees, and Companies House director data.
- Changes to the Peers module's matching logic or files.
- dbt and Splink.
- Scotland, Wales and Northern Ireland sources (OSCR, CCNI, SCVO, WCVA, NICVA, devolved statistics portals and household surveys), since the pilot is London only.
- Automated grant applications and automated partnership outreach. Introductions in phase 6 are consent-based and initiated by a person.
- Participatory mapping beyond charities correcting their own operating areas.
- Dark mode, non-English interface and mobile-native apps.
- Sources whose licence does not permit redistribution.

## Further Notes

- Guiding principles from the requirements document apply throughout: facts before scores, relationships before rankings, place before proximity, evidence before inference, complementarity alongside similarity, and human knowledge alongside institutional data. Absence from a dataset is never presented as absence from a community.
- CharityBase API is live (2026-12-04) and requires a key; its schema exposes trustees with ids and other charities. Charity Commission extract files (charity, area of operation, trustee) and the per-charity UK-CAT file were confirmed downloadable on 2026-12-04 as fallbacks.
- OpenStreetMap data is ODbL: derived outputs carry attribution and share-alike terms. Charity Commission, ONS, DfE and NHS ODS data are OGL. 360Giving and Open Referral UK licences are per publisher and must be checked per source.
- The team's cleaned master charity list, if it becomes available, replaces CharityBase as the organisations input. No other change is needed.
- Upstream hosting and the shared LLM key may stop after the hack day. The work stays AGPL and can be forked to independent hosting later.
- Open Referral UK inventory settled: see "Open Referral UK roles". The contributor machine has little free disk, so pipelines prefer filtered or bbox-limited downloads (for example Overture Places queried by London bbox) over full national dumps.
