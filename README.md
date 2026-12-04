# Charity Peer Finder

Find UK charities that work on similar issues, at a similar scale, near a given place — then compare them and draft a partnership brief.

Built for **Charity Tools Hack Day #1** (4 December 2026). Live at [hd1-charity-toolkit.poteris.dev](https://hd1-charity-toolkit.poteris.dev).

| | |
| --- | --- |
| **Problem** | Local charities often cannot see who else serves the same communities or causes nearby. |
| **Approach** | Query public register data, score peers on purpose / size / location, map and compare them. |
| **Stack** | SvelteKit 3 · Svelte 5 · TypeScript · Leaflet · Cloudflare Workers |
| **Licence** | [AGPL-3.0-or-later](./LICENSE) |
| **Repository** | [github.com/poteris-hackday-projects/hd1-charity-toolkit](https://github.com/poteris-hackday-projects/hd1-charity-toolkit) |

---

## Product surface

| Area | What it does |
| --- | --- |
| **Workspace** | Purpose / charity number / postcode search with radius, income, register, age and school-noise filters. Purpose autocomplete. Optional “Near me” geolocation for a UK postcode. |
| **Map** | Leaflet map of origin, focus charity and peers (Esri streets or OSM). Region shortcuts and fly-to on selection. |
| **Compare** | Shortlist of **three** peers by default (top matches auto-selected after each search). Side-by-side facts and optional AI partnership brief. |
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
  └─ Tavily         — optional current funding search (server-only key)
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
6. **Explore funders** opens the Funders tab with selected peers and public project context; register IDs are translated to the identifiers used by grant records. Returning to Workspace or Compare preserves the search and peer selection.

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
    data/peers.ts              # Purpose vocabulary, income presets, map regions
    server/
      charity.ts               # OpenCharities + scoring + geocoding
      brief.ts                 # Partnership brief (LLM + heuristic)
      llm.ts                   # OpenRouter client
      trustees.ts              # Board / trustee helpers
      auth.ts                  # Demo admin profile helpers (no login UI)
    trustees.ts                # Graph helpers shared with the UI
  routes/
    +page.svelte               # Main workspace / compare / trustees / sources
    +page.server.ts            # Search load
    settings/                  # Full settings UI
    funders/                   # Separate funding planner
    grants/                    # Grant history and programme library
    api/funders/               # Peer-supported funders + live funding search
    api/brief/                 # POST partnership brief
    api/trustees/              # Charity trustee lookup
    peers/+page.server.ts      # Redirect → /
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
| `OPENROUTER_API_KEY` | **gitignored** `.env.development.local` or hack-day Environment | Enables AI briefs |
| `TAVILY_API_KEY` | **gitignored** `.env.development.local` or Worker secret | Enables current funding searches |

Copy non-secrets from `.env.development`. Put the LLM key only in `.env.development.local` (or the project Environment panel for production). Without a key, Compare still works with a heuristic brief.

Funders can compare reviewed programmes without Tavily. Peer award evidence needs an imported D1 grant snapshot; setup, refresh jobs and funding checks are documented in [docs/funders.md](docs/funders.md). Live discoveries show source links and checks still needed; a search result does not confirm that applications are open.

---

## Deployment

- Hosting: Cloudflare Workers via `@sveltejs/adapter-cloudflare`
- Public URL: `https://hd1-charity-toolkit.poteris.dev` (`SITE_URL` in `wrangler.jsonc`)
- CI: push / merge to `main` runs `.github/workflows/deploy.yml` and deploys the Worker

Do not enable `workers_dev` in this hack-day setup; the deploy token is scoped to this Worker only.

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

---

## Safety and data policy

Aligned with hack-day infrastructure terms:

- Use **public register** text only. Do not load real personal data or confidential casework into the app or into AI briefs.
- Do not commit secrets. Keys belong in `.env.development.local` or the project Environment panel.
- Repository is public; only contribute material you have rights to share.
- LLM credit is for **runtime** app features, not for coding agents that write this repository.

School / PTA / preschool-style names are filtered by default because they dominate register search noise for service-charity peer matching. That filter is a product default, not a legal classification.

---

## Walkthrough

1. Open `/` (or the live URL). Allow location if you want “Near me”; otherwise enter a postcode (e.g. `E2 7DG`).
2. Search a purpose such as `refugees` or `homelessness`, or a charity number plus postcode.
3. Inspect peers on the map and list; open websites / register profiles as needed.
4. Open **Compare** — three top peers are selected by default; generate a brief if OpenRouter is configured.
5. Open **Trustees** for shared-board structure in the current result set.
6. Use **Settings** for defaults (radius, register, income, map, organisation profile, export / brief options).
7. Choose **Explore funders** below your search results (or the **Funders** tab), describe the project, enter the amount and confirm the location, then press **Find funding**. Switch back to Workspace or Compare without losing the form or results. For a standalone prefilled example, open `/funders?demo=youth-club`; the charity and awards are real and the project brief is illustrative.

---

## Operational notes

- **URL is the API for search.** Sharing a filtered URL reproduces the same query.
- **Compare limit is fixed at 3** in product behaviour (settings and client enforce this).
- **Peer result count** is configurable in Settings (clamped server-side, typically 10–28).
- **AI briefs** never invent contact details; they are instructed to use only supplied register facts, with a heuristic fallback when the model is unavailable.
- Typecheck with `pnpm check` before pushing; deploy is automatic from `main`.

---

## Licence

GNU Affero General Public License v3.0 or later — see [`LICENSE`](./LICENSE).
