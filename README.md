# Steward Kit

**Four charity problems → one web app** for trustees and managers who don’t have a tech team.

| Module | Challenge | What it does |
| --- | --- | --- |
| **Peers** | Charity Peer Finder | Find similar nearby charities for partnership / benchmarking |
| **Rules** | Clear Trustee Guidance (+ light onboarding) | Separate Charity Commission *must-dos* from board choices |
| **Safety** | Cyber Resilience + Scam Spotter | Short trustee actions, IT-provider questions, email scam walkthrough |
| **Stack** | Tech Stack Optimiser | Spot overlapping tools and nonprofit discount prompts |

- **Live:** https://hd1-charity-toolkit.poteris.dev  
- **Repo:** https://github.com/poteris-hackday-projects/hd1-charity-toolkit  
- **Event:** Charity Tools Hack Day #1 (Poteris CIC)  
- **Licence:** AGPL-3.0-or-later

---

## Quick start

```sh
# Node >= 22.12, pnpm available (corepack enable && corepack prepare pnpm@10.28.0 --activate)
pnpm install

# Optional: AI features (Rules explainer, Scam Spotter)
# Copy the Environment block from the hack day project page into:
#   .env.development.local
# Never commit that file — the repo is public.

pnpm dev          # http://localhost:5173
pnpm check        # types + svelte-check
pnpm build        # Cloudflare Worker build
pnpm preview      # Worker-like runtime at http://localhost:8787
```

Push / merge to `main` → GitHub Actions deploys the Worker automatically.

---

## Architecture

```
Browser (Svelte 5 UI)
    │  form POST / progressive enhancement
    ▼
SvelteKit routes (+page.server.ts)
    ├── Peers     → Find that Charity + postcodes.io + local peer seed
    ├── Rules     → curated guidance (+ OpenRouter explainer)
    ├── Safety    → curated cyber copy (+ OpenRouter scam check)
    └── Stack     → curated tool catalogue (overlap math in-process)
    ▼
Cloudflare Workers (@sveltejs/adapter-cloudflare)
    bindings: DB (D1), BUCKET (R2), EMAIL  — available, not required by current MVP
```

**Stack:** SvelteKit 3 · Svelte 5 · TypeScript · Vite · Cloudflare Workers · OpenRouter (OpenAI-compatible).

Server-only code lives under `src/lib/server/` or `+page.server.ts`. Secrets are read from `$app/env/private` at **runtime**, never baked into the client bundle.

---

## Product modules

### 1. Peers — `/peers`

1. Resolve a **focus charity** by number or name.  
2. Infer purpose tags from description / keywords.  
3. Geocode the user’s postcode.  
4. Score a **local seed set** by tag overlap, distance, and income band.  
5. Return ranked peers for partnership / benchmarking.

| Step | Source | Real? |
| --- | --- | --- |
| Charity profile by number/name | [Find that Charity](https://findthatcharity.uk/) (`/orgid/GB-CHC-{n}.json`, `/reconcile`) | **Yes — live public API** |
| Postcode → lat/lng | [postcodes.io](https://postcodes.io/) | **Yes — live API** |
| Suggested peer list | `src/lib/data/peers.ts` | **Curated seed** (mix of public-style entries + labelled demos) |

> Peers does **not** scan the full Charity Commission register for every nearby org. The seed is sized for a reliable hack-day demo. Extending it: enlarge `PEERS` or pipe in open data dumps / the Commission API.

### 2. Rules — `/guidance`

- Curated cards: **Must do** vs **Board can decide** (+ “ask next”).  
- Light **onboarding timeline** for new trustees.  
- Optional **plain-English explainer** via OpenRouter (server-side).

Content: `src/lib/data/guidance.ts`, `src/lib/data/onboarding.ts`.

### 3. Safety — `/safety`

- Five trustee-ready cyber actions.  
- Plain IT-provider questions with good-answer / red-flag guidance.  
- **Scam Spotter:** paste a redacted message → short LLM walkthrough.

Content: `src/lib/data/cyber.ts`. Soft guard rejects obvious full card numbers.

### 4. Stack — `/stack`

- Checklist of common charity tools.  
- Overlap detection when two tools in the same job are ticked.  
- Discount / watch-out hints (points people at [Charity Digital](https://www.charitydigital.org.uk/) — does not scrape it).

Content: `src/lib/data/stack.ts`.

---

## Repository map

```
src/
  app.css                 # Design system (tokens, layout, motion)
  app.html
  env.ts                  # Env var schema (OPENROUTER_*, SITE_URL, SMTP_URL)
  lib/
    data/                 # Curated content + peer seed (no personal data)
      peers.ts
      guidance.ts
      onboarding.ts
      cyber.ts
      stack.ts
    server/
      llm.ts              # OpenRouter chat completions (server-only)
      charity.ts          # Find that Charity + postcodes + peer scoring
  routes/
    +layout.svelte        # Shell, nav
    +page.svelte          # Home hub
    peers/                # Peer finder
    guidance/             # Rules + onboarding + explainer
    safety/               # Cyber + scam spotter
    stack/                # Tech stack optimiser
wrangler.jsonc            # Worker name, D1/R2/email bindings, vars
.github/workflows/deploy.yml
.env.development          # Laptop-safe non-secrets (committed)
.env.development.local    # Secrets — gitignored
```

Add a page: create `src/routes/<name>/+page.svelte` (+ optional `+page.server.ts`).

---

## Data & safety rules

Followed for the hack day and for anyone forking this:

| Rule | Practice in this repo |
| --- | --- |
| No real personal data | Seed + public register fields only |
| Don’t send confidential charity info to an LLM without agreement | Prompts ask for redacted / generic situations |
| Secrets never in git / chat / slides | `.env.development.local` gitignored; LLM key only in Worker / local env |
| OpenRouter key = **app runtime only** | Not for Cursor / Copilot / coding agents — use your own keys there |
| Public repo, OSI licence | AGPL-3.0-or-later |

---

## Environment & secrets

| Name | Where | Purpose |
| --- | --- | --- |
| `OPENROUTER_API_KEY` | Project Environment → Worker + local `.env.development.local` | LLM features |
| `TAVILY_API_KEY` | Project Environment → Worker + local `.env.development.local` | Live funding discovery in Funders |
| `OPENROUTER_MODEL` | `wrangler.jsonc` `vars` / `.env.development` | Default `openrouter/auto` |
| `SITE_URL` | `.env.development` locally | App URL (emails, absolute links) |
| `SMTP_URL` | `.env.development` locally | Mailpit in dev (`smtp://localhost:1025`) |
| `CLOUDFLARE_*` | GitHub `production` environment | Deploy only (not in app code) |

Read secrets **only** in server code via `$app/env/private` (declared in `src/env.ts`).

LLM helper: `src/lib/server/llm.ts` → `https://openrouter.ai/api/v1/chat/completions`.

---

## Cloudflare bindings

Provisioned by the hack day app (keep binding names):

| Binding | Service | Used by MVP? |
| --- | --- | --- |
| `DB` | D1 SQLite | Not yet — free for saved searches / audit logs |
| `BUCKET` | R2 files | Not yet |
| `EMAIL` | Send as `hd1-charity-toolkit@poteris.dev` | Not yet |

Keep `workers_dev: false` in `wrangler.jsonc`. Max **3** cron triggers.

Access bindings in server handlers via `event.platform.env`.

---

## Collaboration & deploy

1. Branch → PR (anyone on the project).  
2. Only full-access members merge / push `main`.  
3. `main` runs `.github/workflows/deploy.yml` → Worker `hd1-charity-toolkit`.  
4. Read PRs carefully: `main` deploys with live secrets.

---

## Extending (engineer backlog)

High-value next steps if you continue after the hack day:

1. **Peers:** replace / augment `PEERS` with Charity Commission open data or Find that Charity bulk search; cache profiles in D1.  
2. **Rules:** load official CC guidance snippets behind citations; version the card set.  
3. **Safety:** store “last reviewed” checklist state in D1 per org (still no PII).  
4. **Stack:** import a Charity Digital offer CSV periodically into `stack.ts` or D1.  
5. **Auth:** optional magic-link for a charity workspace (email binding).

---

## Demo script (5 minutes)

1. **Home** — one hub, four modules.  
2. **Peers** — try “Red Cross near E2” → live focus profile + seeded peers.  
3. **Rules** — open a must-do / can-decide card; optional explainer.  
4. **Safety** — skim five actions; paste a **made-up** invoice into Scam Spotter.  
5. **Stack** — tick Google + Microsoft + Zoom → overlaps + discount hints.

---

## After the event

- Hack day hosting and the shared LLM key may stop.  
- Fork to your own account and attach your own OpenRouter / Cloudflare project to keep running.

---

## Licence

GNU Affero General Public License v3.0 or later — see `LICENSE`. Charities (and anyone else) may use and build on this; if you run a modified version as a network service, you must share your changes under AGPL.

## Funder module

The funding module consumes the peer IDs returned by the existing Peer Finder. It does not own charity lookup or peer ranking. See [the funder integration and maintenance guide](docs/funders.md) for the API contract, local demo, scheduled refreshes and activation steps.
