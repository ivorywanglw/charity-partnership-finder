# Charity Peer Finder

Charities often don’t know who else works on the same issue nearby. This app finds organisations with a similar **purpose**, **size** and **location** for partnerships and benchmarking — using Charity Commission open data.

- **Challenge:** Charity Peer Finder (Charity Tools Hack Day #1)
- **Data:** [OpenCharities](https://opencharities.uk/data) (`/search.json` + charity JSON) — no API key; [postcodes.io](https://postcodes.io/) for map geocoding. Official [Charity Commission API](https://api-portal.charitycommission.gov.uk/) needs a developer key.
- **Skills:** APIs, data analysis
- **Live:** https://hd1-charity-toolkit.poteris.dev
- **Repo:** https://github.com/poteris-hackday-projects/hd1-charity-toolkit
- **Licence:** AGPL-3.0-or-later

---

## Quick start

```sh
# Node >= 22.12, pnpm (corepack enable && corepack prepare pnpm@10.28.0 --activate)
pnpm install
pnpm dev          # http://localhost:5173
pnpm check
pnpm build
pnpm preview      # http://localhost:8787
```

Push / merge to `main` → GitHub Actions deploys the Worker automatically.

---

## How it works

1. Search by **purpose**, charity **number**, and/or **postcode** (OpenCharities + postcodes.io).
2. Enrich top hits with OpenCharities detail JSON (website, classifications, activities).
3. Score on **purpose**, **size**, and **location**; plot peers on an OSM map.
4. Compare up to three peers and generate a **partnership brief** (OpenRouter when configured; heuristic fallback otherwise).
5. Open **Funders** for a separate funding planner: one search combines reviewed programme conditions, web discoveries and award evidence for your selected peers. See [integration and data maintenance](docs/funders.md).

```
Browser (Svelte 5)
    │  GET filters / POST /api/brief
    ▼
SvelteKit  →  OpenCharities + postcodes.io + optional OpenRouter
    ▼
Cloudflare Workers (@sveltejs/adapter-cloudflare)
```

**Stack:** SvelteKit 3 · Svelte 5 · TypeScript · Leaflet · Cloudflare Workers.

Server-only: `src/lib/server/charity.ts`, `brief.ts`, `llm.ts`. Public register fields only — never paste personal data.

---

## Repository map

```
src/
  app.css
  app.html
  env.ts
  lib/
    components/PeerMap.svelte
    data/peers.ts          # seed peers + map helpers
    server/charity.ts      # register lookup, scoring, geocode
  routes/
    +layout.svelte
    +page.svelte           # Peer Finder UI
    +page.server.ts        # form action
    peers/+page.server.ts  # redirect → /
```

---

## Data & safety

| Rule | Practice |
| --- | --- |
| No real personal data | Public register + seed only |
| Secrets never in git | `.env.development.local` gitignored |
| Public repo, OSI licence | AGPL-3.0-or-later |

The official Charity Commission API requires a developer-hub key. Find that Charity exposes the same open register for hack-day demos without that key.

---

## Settings

| Variable | Where | Purpose |
| --- | --- | --- |
| `OPENROUTER_API_KEY` | Hack day Environment → `.env.development.local` | AI briefs on Compare |
| `TAVILY_API_KEY` | Hack day Environment + local `.env.development.local` | Server-side funding discovery; optional, reviewed matches remain available |
| `OPENROUTER_MODEL` | `.env.development` / `wrangler` vars | Default `openrouter/auto` |
| `SITE_URL` | `.env.development` | App URL |

## Demo script

1. Open `/` — try **Red Cross · E2** or purpose `refugees` near `E2 7DG`.
2. Open peer **Website** / **Profile**; add 2–3 to **Compare**.
3. Click **Generate AI brief** for partnership angles (heuristic if no LLM key).
4. Click **Funders**, enter an amount and project plans, then **Find funding**. Or open `/funders?demo=youth-club` for a prefilled example. Grant history is available at `/grants?tab=awards`.

---

## Licence

GNU Affero General Public License v3.0 or later — see `LICENSE`.
