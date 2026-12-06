# Charity Partnership Finder

A place-based partnership, peer and funding finder for charities. Find UK charities that work on similar issues, at a similar scale, near a given place. See what a local area needs and who already works there. Then shortlist partners, look for shared funders and draft a partnership brief.

This project started at **Charity Tools Hack Day #1** (4 December 2026) and is now developed independently. See [Origin and credits](#origin-and-credits).

| | |
| --- | --- |
| **Problem** | Local charities often cannot see who else serves the same communities or causes nearby, what the area needs, or which funders back similar work. |
| **Approach** | Query public register data, score peers on purpose / size / location, and add open place data (London first) on a shared map. |
| **Stack** | SvelteKit 3 · Svelte 5 · TypeScript · Leaflet · Cloudflare Workers |
| **Licence** | [AGPL-3.0-or-later](./LICENSE) |
| **Repository** | [github.com/ivorywanglw/charity-partnership-finder](https://github.com/ivorywanglw/charity-partnership-finder) |
| **Started as** | [poteris-hackday-projects/hd1-charity-toolkit](https://github.com/poteris-hackday-projects/hd1-charity-toolkit) |

---

## Product surface

| Area | What it does |
| --- | --- |
| **Workspace** | Purpose / charity number / postcode search with radius, income, register, age and school-noise filters. Purpose autocomplete. Optional “Near me” geolocation for a UK postcode. |
| **Map** | Leaflet map of origin, focus charity and peers (Esri streets or OSM). Region shortcuts and fly-to on selection. |
| **Collaborate** | Shortlist of **three** peers by default (top matches auto-selected after each search). Side-by-side facts, collaboration suggestions and an optional AI partnership brief. |
| **Place** (London) | Off by default: switch it on in the Workspace or open `/?place=1`. Adds borough, ward, MSOA and LSOA layers and three modes: **Around me** (charities, community assets and activity sessions near the search), **Needs vs provision** (148 open indicators against local charity provision) and **Expansion candidates**. An area profile, a network view and **Ask** / **Explain** tools work from the same loaded data. Every layer shows its source and licence. |
| **Funders** | Workspace tab carries over selected peers, purpose and location. A shortcut after search invites users to explore funders. One **Find funding** search combines reviewed programmes and current web discoveries; the form and results persist between tabs. Direct `/funders` links still work. |
| **Grant history** | `/grants` browses public grant awards and programme sources. Import and refresh instructions are in [the funding guide](docs/funders.md). |
| **Trustees** | Many-to-many graph of people ↔ boards from enriched search results, plus charity-number lookup. |
| **Settings** | Workspace defaults, organisation profile, AI/map preferences, privacy notes. Stored in the browser (`localStorage`). |
| **Export** | CSV of peers (optional organisation metadata header rows). |

There is **no login or registration**. The workspace runs as a demo `admin` identity with settings held client-side.

---

## Architecture

```
Browser (Svelte 5 UI)
  │  GET /?q&number&postcode&radius&…
  │  POST /api/brief
  │  GET  /api/trustees
  ▼
SvelteKit (Cloudflare Workers)
  │
  ├─ OpenCharities  — search.json + charity .json (no API key)
  ├─ postcodes.io   — geocode / reverse geocode / bulk HQ coords
  ├─ OpenRouter     — optional LLM briefs (server-only key)
  ├─ D1             — imported grant history + funding search cache
  ├─ Tavily         — optional current funding search (server-only key)
  └─ static/place/  — open place data for London, exported by scripts/place/
```

**Principles**

- Public register fields only. No personal data pipelines.
- Secrets stay server-side (`OPENROUTER_API_KEY`, `TAVILY_API_KEY`). Never shipped to the client.
- Search and scoring are server-driven (`src/lib/server/charity.ts`). The UI is a thin client over URL state + a few APIs.
- Settings and organisation profile are local preferences, not a multi-tenant account system.

### Request path (search)

1. Parse filters from the query string (`src/routes/+page.server.ts`).
2. Optional focus lookup by charity number; OpenCharities search by purpose / postcode / income / etc.
3. Filter school / PTA noise when enabled; enrich top hits (activities, website, classifications, trustees).
4. Geocode postcodes; score purpose / size / location; return peers, map points and a trustee graph.
5. Client applies workspace defaults (compare shortlist of 3, basemap, auto-open top match, etc.).
6. **Explore funders** opens the Funders tab with selected peers and public project context; register IDs are translated to the identifiers used by grant records. Returning to Workspace or Collaborate preserves the search and peer selection.

### Scoring (summary)

Peers are ranked primarily by a composite of:

- **Purpose** — tag overlap and text match against the focus / query
- **Size** — income band proximity to the focus charity when known
- **Location** — distance from the search centre

Exact weights live in `src/lib/server/charity.ts` and are intentionally not user-tunable.

---

## Repository layout

```
src/
  hooks.server.ts              # No auth gate; workspace identity = admin
  env.ts                       # Declared environment variables
  lib/
    client/
      settings.ts              # localStorage workspace / org settings
      location.ts              # Browser geolocation → postcodes.io
    components/
      PeerMap.svelte           # Leaflet map
      TrusteeChart.svelte      # Trustee hierarchy view
    funding/                   # Funding planner, matching, source cards, workspace handoff
    place/                     # Place: map layers, modes, detail sections, tools, data loaders
    data/peers.ts              # Purpose vocabulary, income presets, map regions
    server/
      charity.ts               # OpenCharities + scoring + geocoding
      brief.ts                 # Partnership brief (LLM + heuristic)
      llm.ts                   # OpenRouter client
      trustees.ts              # Board / trustee helpers
      auth.ts                  # Demo admin profile helpers (no login UI)
    trustees.ts                # Graph helpers shared with the UI
  routes/
    +page.svelte               # Main workspace / collaborate / trustees / sources
    +page.server.ts            # Search load
    settings/                  # Full settings UI
    funders/                   # Separate funding planner
    grants/                    # Grant history and programme library
    api/funders/               # Peer-supported funders + live funding search
    api/brief/                 # POST partnership brief
    api/trustees/              # Charity trustee lookup
    api/place/query/           # Ask / Explain tools for Place
    peers/+page.server.ts      # Redirect → /
static/place/                  # Exported place data and boundary layers (London)
scripts/place/                 # DuckDB export scripts that build static/place/
data/
  Charity-Peer-Finder-Data.xlsx
```

---

## Local development

**Requirements:** Node `>= 22.12`, pnpm `10.28.0` (via Corepack).

```sh
corepack enable
corepack prepare pnpm@10.28.0 --activate
pnpm install
pnpm dev          # http://localhost:5173
pnpm check        # types + svelte-check
pnpm build
pnpm preview      # Worker-shaped preview on :8787
```

### Environment

| Variable | Location | Purpose |
| --- | --- | --- |
| `SITE_URL` | `.env.development` / `wrangler.jsonc` `vars` | Canonical app URL |
| `OPENROUTER_MODEL` | `.env.development` / Worker vars | Model id (default `openrouter/auto`) |
| `OPENROUTER_API_KEY` | **gitignored** `.env.development.local` or Worker secret | Enables AI briefs and the Place Ask / Explain tools |
| `TAVILY_API_KEY` | **gitignored** `.env.development.local` or Worker secret | Enables current funding searches |

Copy non-secrets from `.env.development`. Put the LLM key only in `.env.development.local` (or a Worker secret in production). Without a key, Collaborate still works with a heuristic brief.

Funders can compare reviewed programmes without Tavily. Peer award evidence needs an imported D1 grant snapshot; setup, refresh jobs and funding checks are documented in [docs/funders.md](docs/funders.md). Live discoveries show source links and checks still needed; a search result does not confirm that applications are open.

---

## Deployment

- Hosting: Cloudflare Workers via `@sveltejs/adapter-cloudflare`
- CI: a push to `main` runs `.github/workflows/deploy.yml`, which builds the app and deploys a Worker named after the repository. It reads `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` from a `production` environment.

**Status:** this repository does not deploy yet. `wrangler.jsonc` still names the hack-day D1 database, R2 bucket, email sender and `SITE_URL`. Replace them with your own Cloudflare resources, add the two secrets, then enable Actions. The hack-day version is still live at [hd1-charity-toolkit.poteris.dev](https://hd1-charity-toolkit.poteris.dev).

---

## External data sources

| Source | Role | Auth |
| --- | --- | --- |
| [OpenCharities](https://opencharities.uk/data) | Register search + charity detail JSON (including trustees) | None |
| [postcodes.io](https://postcodes.io/) | Forward / reverse / bulk geocoding for the map | None |
| [OpenRouter](https://openrouter.ai/) | Optional partnership briefs | Server API key |
| [360Giving](https://www.threesixtygiving.org/) | Public historical grant awards, imported into D1 | Public data |
| [Tavily](https://tavily.com/) | Current funding programme discovery and source excerpts | Server API key |
| Map tiles | Esri World Street Map (default) or OpenStreetMap | None |

The official [Charity Commission API](https://api-portal.charitycommission.gov.uk/) requires a developer-hub key. This app uses OpenCharities’ public mirror of register data so demos run without that key.

### Place data (London)

Exported to `static/place/` by `scripts/place/`. Each layer and value in the app carries its own source, date and licence.

| Publisher | Licence |
| --- | --- |
| Office for National Statistics (Open Geography Portal, Nomis) | OGL v3.0 |
| Charity Commission for England and Wales; postcodes.io (ONS Postcode Directory) | OGL v3.0 |
| Ministry of Housing, Communities and Local Government; Department for Work and Pensions; Department for Education; Department for Transport; Department for Energy Security and Net Zero | OGL v3.0 |
| NHS England; Care Quality Commission | OGL v3.0 |
| UK Charity Activity Tags (UK-CAT) | CC BY 4.0 |
| Open Sessions; Sport England | CC BY 4.0 |
| OpenStreetMap contributors | ODbL 1.0 |
| Overture Maps Foundation | CDLA-Permissive-2.0 |
| 360Giving GrantNav (data published by each funder) | CC BY-SA 4.0, plus each publisher's own licence |

Attribution: contains public sector information licensed under the Open Government Licence v3.0. Contains OS data © Crown copyright and database right. Map data © OpenStreetMap contributors, available under the Open Database Licence. Includes data from Overture Maps Foundation.

Directories without an open licence (for example the Kingston and Hounslow service directories) are not included.

---

## Safety and data policy

- Use **public register** text and openly licensed data only. Do not load real personal data or confidential casework into the app or into AI briefs.
- Do not commit secrets. Keys belong in `.env.development.local` or Worker secrets.
- The repository is public; only contribute material you have the rights to share.
- Place shows shared trustees as counts only, never names or IDs.
- A registered address is not treated as a service location, and missing data is shown as missing, never as zero.

School / PTA / preschool-style names are filtered by default because they dominate register search noise for service-charity peer matching. That filter is a product default, not a legal classification.

---

## Walkthrough

1. Open `/`. Allow location if you want “Near me”; otherwise enter a postcode (e.g. `E2 7DG`).
2. Search a purpose such as `refugees` or `homelessness`, or a charity number plus postcode.
3. Inspect peers on the map and list; open websites / register profiles as needed.
4. Open **Collaborate**: three top peers are selected by default; generate a brief if OpenRouter is configured.
5. Open **Trustees** for shared-board structure in the current result set.
6. Use **Settings** for defaults (radius, register, income, map, organisation profile, export / brief options).
7. Choose **Explore funders** below your search results (or the **Funders** tab), describe the project, enter the amount and confirm the location, then press **Find funding**. Switch back to Workspace or Collaborate without losing the form or results. For a standalone prefilled example, open `/funders?demo=youth-club`; the charity and awards are real and the project brief is illustrative.
8. Switch on **Place** (or open `/?place=1`) to see London layers and the Around me, Needs vs provision and Expansion candidates modes for the current search. Click a borough to open its area profile.

---

## Operational notes

- **URL is the API for search.** Sharing a filtered URL reproduces the same query.
- **Collaborate shortlist is fixed at 3** in product behaviour (settings and client enforce this).
- **Peer result count** is configurable in Settings (clamped server-side, typically 10–28).
- **AI briefs** never invent contact details; they are instructed to use only supplied register facts, with a heuristic fallback when the model is unavailable.
- Typecheck with `pnpm check` and run `pnpm test:place` before pushing. Once deployment is set up, every push to `main` deploys.

---

## Origin and credits

This project started at **Charity Tools Hack Day #1** on 4 December 2026 as [poteris-hackday-projects/hd1-charity-toolkit](https://github.com/poteris-hackday-projects/hd1-charity-toolkit). That repository stays the hack-day version. This repository continues it independently, maintained by Lingyi Wang ([@ivorywanglw](https://github.com/ivorywanglw)). It is not affiliated with or endorsed by Poteris or the hack-day organisers.

Contributors to the hack-day version:

- Sagar Gondaliya ([@sagar-gondaliya](https://github.com/sagar-gondaliya))
- Varvara Mikhailova ([@nolongerlaugh](https://github.com/nolongerlaugh))
- Peyman ([@peymanity](https://github.com/peymanity))
- Lingyi Wang ([@ivorywanglw](https://github.com/ivorywanglw))

The full commit history is kept, so every contribution stays attributed. Thanks to Poteris for running the hack day and its infrastructure.

---

## Licence

GNU Affero General Public License v3.0 or later — see [`LICENSE`](./LICENSE). Copyright in each contribution stays with its author. If you run a modified version as a network service, the AGPL requires you to offer its users the corresponding source code, for example with a link to your repository.
