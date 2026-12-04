# Funder module: integration and maintenance

This module takes the organisations selected by the team's Peer Finder and returns funders with
recorded support for those organisations. It does not scrape or rank charity profiles, change the
team's matching algorithm, or train a model. Peer quality and identifier accuracy remain inputs.

## Integration boundary

- Peer team: charity lookup, descriptions, geography, similarity and ranked peer IDs.
- Funder module: award history, potential funders, evidence, reviewed application programmes and data refreshes.
- Handoff: registered organisation IDs, not charity-name matching. Duplicate peer IDs count once.

`src/routes/peers/+page.server.ts` passes `result.focus?.id` and `result.peers.map(p => p.id)` to
`recommendFunders`. The page appends `FunderRecommendations.svelte` below the existing results.
Failure of funding lookup leaves the peer results usable. The existing peer seeds include demo
entries: funder evidence only matches supplied IDs and uses the publisher's actual recipient names.
Do not present a name/ID mismatch in a seed entry as a verified peer relationship.

Other frontends can call the independent endpoint:

```http
POST /api/funders
Content-Type: application/json

{
  "charityId": "GB-CHC-302947",
  "peerIds": ["GB-CHC-1202180", "GB-CHC-303145", "GB-CHC-1123902", "GB-CHC-1190960", "GB-CHC-1164277"]
}
```

`charityId` is optional. `peerIds` must contain 1–30 organisation identifiers. The response includes
`funders`, their `peerCount`, one latest award per supported peer in `evidence`, reviewed
`opportunities`, `matchedPeerIds`, `observedThrough`, and `existingFundersExcluded`.
Invalid input returns 400; unavailable history returns 503; no matching funding is a successful
response with an empty funder list. No private charity or applicant information is required.

The baseline counts one supported peer per funder in the last five years of the observed history.
Repeated grants and larger amounts do not multiply votes. Ties use the latest award date, then
funder ID. If the target charity is known, its existing funders are excluded using all available
history, including older awards and currencies. Recommendations use GBP awards. This is evidence
for investigation, not a calibrated prediction or proof that a charity is eligible to apply.

The library at `/grants` and `GET /api/grants?q=boxing&year=2025&page=1` covers all valid organisation
recipients in the London GrantNav export, including recipients outside the old London youth cohort.
It is not complete UK grant coverage. Full-text searches are literal words, not SQL/FTS expressions.
The library preserves multiple currencies and source attribution per award.

## Local rehearsal

Run Python 3.11+ (SQLite FTS5) and Node 24+ with dependencies installed. A full refresh downloads a
large regional CSV, validates its row count against the official summary before and after download,
builds SQLite and D1 import SQL, and packages the derived snapshot:

```sh
python3 scripts/refresh_funder_data.py --output data/snapshots/UNIQUE_RUN_ID
python3 scripts/import_funder_snapshot.py data/snapshots/UNIQUE_RUN_ID --local
pnpm dev
```

For an offline rehearsal, add `--raw /path/to/london.csv --expected-rows VERIFIED_SOURCE_COUNT
--observed-date YYYY-MM-DD` to the refresh command. Use the actual observation date of those files.
Output directories cannot be overwritten. The original raw CSV is not part of the archive.

The 4 December 2026 rehearsal has 179,502 awards, 266 funders and 51,702 organisation recipients.
The request above returns Sport England first, with five supported peers. You can also use the
existing `/peers` form; it passes the team's actual peer results to this endpoint's shared function.

## Scheduled updates

| Workflow | Schedule (UTC) | Result |
| --- | --- | --- |
| Review funding programmes | Daily 07:17 | Current review queue in the run summary and JSON/Markdown artifact |
| Refresh funding history | Mondays 06:43 | Validated archived snapshot, then refreshed D1 history |

In London those times are one hour later during BST. Actions schedules are best-effort, not exact
delivery guarantees. Both workflows can be run manually from Actions. Daily review artifacts are
retained for 90 days; weekly snapshot releases are retained until explicitly deleted.

The weekly job runs on `main` in the existing `production` environment. It reads the active D1
manifest, rejects incomplete downloads and >20% falls in award, funder or recipient counts, and
archives a new immutable `funding-snapshot-*` release before changing live data. Its archive includes
SQLite, import SQL, reviewed programme facts, source attribution and SHA-256 checksums. A failed
refresh does not activate an incomplete snapshot. A published archive alone does not imply a
successful live import: the workflow's import step is the source of deployment status.

The importer verifies checksums, creates versioned tables, and switches the active pointer after
the import. It verifies the count and retains the active and previously active versions. Older
funder tables can then be removed because their complete snapshots are archived; other modules'
tables are never touched. Retrying the same snapshot is idempotent. D1 updates become visible on
the next request; no Worker rebuild is needed for new award history.

The `allow_large_drop` manual input is only for an investigated legitimate reduction. Do not
enable it to bypass a partial download. Download size limits and row-count checks still apply.

## Reviewing current programmes

The reviewed catalogue is `src/lib/data/opportunities.json`. The daily job checks official text
and linked guidance URLs. It queues changed pages, fetch failures, elapsed deadlines and reviews
that are due. Exit codes are 0 (no action), 1 (review needed), 2 (fetch failure); the queue is
uploaded even when the job is red. Normal navigation changes can also trigger review.

Open Actions → **Review funding programmes** → latest run to see the one current queue.
Review the linked guidance and update the relevant status, amounts, eligibility and deadlines.
Update `reviewedAt` and copy the report's matching `sha256` to `sourceSha256` together with the facts.
Commit the catalogue update through the team's normal workflow; it becomes visible after deploy.
The checker never silently renews a review date or infers that a page returning HTTP 200 is open.

After 14 days without review, these programmes become **Needs a fresh check** on read and are
excluded from the open-only library view. An explicitly recorded deadline closes a programme at
that instant. Source fetch failures are review-queue signals, not automatic edits to the app's
catalogue. New programmes still need discovery and a human source review before addition.

## Activation and permissions

The schedules only run after the workflow files are merged into the repository's default branch
and Actions is enabled. A feature-branch preview does not activate them. The history job additionally
requires the existing production secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`; the token
must have D1 write access to this app's DB. A Worker-deploy-only token may not have that permission.
Use a token scoped to this app, not another project's database. GitHub's built-in token needs
`contents: write` to archive snapshot releases; no PAT is required by the workflow.

After merging, run **Refresh funding history** once to populate the hosted DB and **Review funding
programmes** once to establish the queue. Confirm successful run results before claiming automatic
updates are active. No production writes are made by local tests or by a pull-request check.
The existing Worker deployment workflow and other teams' resource bindings are unchanged.

## Verification and recovery

```sh
pnpm test:funding
pnpm test:funding-data
pnpm check
pnpm build
```

Tests cover peer ID validation, duplicate-vote prevention, all-history exclusions, missing history,
programme expiry, literal search, pagination, incomplete exports, conflicting grant IDs, immutable
archives, checksum failures and the cleanup table allowlist.

If refresh fails, inspect the workflow and keep serving the previous active snapshot. For rollback,
download a trusted snapshot release, verify the archive manifest, and restore its previously active
table pointer deliberately. The importer rejects accidental older-observation replacements; it does
not have a broad automatic rollback bypass. Preserve old snapshot archives for future evaluation:
an old award date is not evidence that its record was available before our observation date.
