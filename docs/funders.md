# Funder module: integration and maintenance

The **Funders** tab inside the main workspace compares a project with reviewed funding programme conditions.
It also uses organisations selected by the team's Peer Finder to show recorded funder support.
It does not change the team's peer matching algorithm or train a model. Peer quality and identifier
accuracy remain inputs. The grant library at `/grants` is accessible from the same tab.

## Integration boundary

- Peer team: charity lookup, descriptions, geography, similarity and ranked peer IDs.
- Funder module: award history, potential funders, evidence, reviewed application programmes and data refreshes.
- Handoff: registered organisation IDs, not charity-name matching. Duplicate peer IDs count once.

The current workspace lives at `/`; `/peers` redirects there. Its **Funders** tab uses
`fundingLink(focus, selectedPeers, purpose, location)` from `src/lib/funding/handoff.ts`. It takes the
Compare selection, or all returned peers if none are selected. The URL carries the focus charity ID,
name, optional income, peer IDs, purpose, location and a validated return link to the original search.
`ew/302947` identifiers from OpenCharities become `GB-CHC-302947` for historical award joins; Scottish
and Northern Irish register IDs are mapped separately. Deduplication and self-exclusion happen after
normalization, including for direct `/api/funders` callers.

After a successful search, a **See who could support your work** card shows the peer selection and
opens Funders inside the same workspace. Compare has the same shortcut. `WorkspaceFunders.svelte`
loads the planner on first use through `GET /api/funders/planner`, using the same server helper as
the standalone `/funders` page. Switching tabs keeps the form and results mounted. Changing peers
refreshes award evidence without discarding the project or repeating a paid web search; changing the
charity, purpose or location starts a new project. Stale context stays hidden while the new evidence loads.

The direct `/funders` URL and demo still work. `FundingShell.svelte` wraps those direct visits and
the grant library. The workspace's map, Compare, Trustees and Settings
remain independent of the funding database. The project form works without peers or a populated award
database; web search still needs the app's D1 binding for its cache. Direct visits use the saved
organisation postcode and country preference when no explicit context is supplied. The England/Wales
register does not identify which country the project operates in: the visible country default must be
confirmed by the user. No account email, phone or contact name is sent in the funding handoff.
Names and income in URLs are user-supplied context, not an authoritative registry lookup.

## Programme matching

The form starts with a free-text **Purpose**, then asks for the total grant request, project focus,
cost category, start date and country. Annual organisation income is optional. Purpose carries over
from Peers and stays editable. The combined search requires a purpose; the structured matching function
still supports an empty description for baseline comparisons.
`src/lib/funding/matching.ts` produces a pass, mismatch or unknown for each checked condition:

- A confirmed mismatch puts a programme in **Not a fit**, regardless of peer support.
- **Worth exploring** means the basic checked fields match; the full eligibility review is still required.
- Missing or ambiguous rules produce **To check**, never an assumed pass or rejection.

The catalogue's optional `conditions` object stores source-backed total/annual/typical amount bounds,
country coverage, allowed/excluded cost categories, focus, income thresholds and lead times. Annual
or typical grant amounts are not hard limits on the total request. A minimum application lead time
can rule out a start date; an indicative decision time only prompts a check. Local geography,
applicant legal form, beneficiary requirements and other unstructured restrictions remain visible
in `toConfirm`. An out-of-date review disables its old conditions rather than applying stale
limits. A closed programme is set aside.

Results sort by match category, current open status, purpose word overlap, checked matches, supported
peer count, then programme ID. `purpose.ts` counts distinct shared terms from programme titles,
non-exclusion eligibility clauses and reviewed focus labels. A small explicit English synonym map
connects terms such as football to sport; repeated words do not increase the score. Cards show the
terms used. This is a lexical baseline, not a trained model or an eligibility check, and it does not
interpret negation or full sentence meaning. No match leaves the other checks and programmes visible.
Purpose does not override mismatches or change the checked project focus. The planner requests up to
300 historical funder candidates before matching programmes;
the independent API retains its five-funder default. Peer evidence is funder-level and does not prove
eligibility for a particular programme. No success probability or model performance is claimed.

## Live opportunity discovery

Funders has one **Find funding** button and one shortlist. Each submission checks the reviewed
programmes immediately and adds web discoveries to the same list when they arrive. There is no
source-mode selector or separate search action. The submitted project is kept with its results;
editing the form shows a reminder to search again, so old web results never silently describe a new
request. Demo links prefill the form without making a paid search automatically.

Web discovery uses Purpose, country, optional town/region and requested amount. The amount selects a
small-grant query for requests up to £20,000; it is not an eligibility filter on web results. Structured
focus/cost/date/income checks use reviewed programme conditions. Web-only sources remain **To check**.
Reviewed fits come first, followed by two reviewed leads alternating with one discovery. Known
mismatches stay in **Not a fit**, even when web search finds the same programme. Exact source URLs are
merged after removing tracking parameters, fragments, `www` and trailing slashes; different programme
paths on the same funder domain remain separate. A source retrieval does not renew reviewed conditions.
If external search fails or is not configured, the available programme matches remain in the list.

Get a [Tavily API key](https://app.tavily.com), add `TAVILY_API_KEY=...` to the gitignored
`.env.development.local`, and restart the dev server if it does not reload automatically. For the
hosted application, add the same variable as a secret in the hack-day project's Environment page.
`src/env.ts` declares it as an optional runtime private variable; the API key is never sent to the
browser. Local configuration does not configure production. This feature does not require an LLM key.

```http
POST /api/funders/live
Content-Type: application/json

{"purpose":"Football sessions for disadvantaged young people","country":"England","area":"London","amount":8000}
```

One discovery run makes two parallel [Tavily Search](https://docs.tavily.com/documentation/api-reference/endpoint/search)
calls, each with basic depth and up to eight results: one restricted to known funder websites and the
government grants service, and one broader search that also allows new websites. Results are deduplicated,
social/donation/history/parliamentary sources are filtered, and each hostname is capped at two results.
The shortlist reserves room for three known/government sources and two discoveries, filling unused slots
from the remaining results. Up to five source URLs are read in one
[Extract request](https://docs.tavily.com/documentation/api-reference/endpoint/extract).
Only fixed Tavily endpoints receive the key. Returned URLs must be public HTTPS URLs. Source text is
rendered as text, with no external HTML or model-generated answer execution.

Cards distinguish known funder domains, government domains and newly discovered sites whose publisher
needs checking. A known domain does not verify the individual programme. A successful page read shows
the retrieval time and short excerpts about application windows, amounts or eligibility, where found.
These are text excerpts, not parsed current deadlines or hard amount limits. **Application window not
confirmed** remains explicit: old open wording, a search snippet, or HTTP 200 never establishes that a
round is open today. A failed read leaves a source link and search excerpt, without fabricated facts.
Discovery uses the provider's search index, which may contain older pages. A source retrieval time is
not its publication or last-update date, and does not promise complete coverage or current eligibility.

The module creates only `funder_live_search_cache` and `funder_live_search_usage` in the app's D1 DB.
Cache keys hash the normalized input plus the query-version identifier. Complete searches are reused
for 12 hours, partial searches or reads for 15 minutes. If a refresh fails, results at most seven days old can be
returned with an explicit stale notice and their original timestamps. Older rows are cleaned up on
successful searches. No API keys or full extracted pages are stored; input, source URLs and short
excerpts are retained. Users should describe public charitable work, not private beneficiary records.

An atomic, site-wide guard allows 30 uncached discovery attempts per UTC hour (each up to two Search
calls and one Extract call). Identical concurrent
requests in one Worker instance share a request; requests in different instances still count against
the shared limit. Cached hits do not consume that allowance. Timeouts and provider limits return a
plain error, or a labelled fallback. Missing credentials do not stop the reviewed catalogue or peers.
The daily programme review and weekly historical snapshots remain separate workflows; web discovery
does not silently modify the curated catalogue or historical award data.

## Historical funding API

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
The request above returns Sport England first, with five supported peers. Open
`/funders?demo=youth-club` for a prefilled £8,000 sport project. Choose **Find funding**:
Movement Fund is worth exploring, and web discoveries join the same shortlist.
Changing the request to £30,000 and searching again moves it to Not a fit with the £15,000 limit explained. The charity
and grant records are real; the project brief is explicitly illustrative. The workspace's **Funders**
link carries the team's actual peer results into the planner.

## Scheduled updates

| Workflow                  | Schedule (UTC) | Result                                                             |
| ------------------------- | -------------- | ------------------------------------------------------------------ |
| Review funding programmes | Daily 07:17    | Current review queue in the run summary and JSON/Markdown artifact |
| Refresh funding history   | Mondays 06:43  | Validated archived snapshot, then refreshed D1 history             |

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
Review the linked guidance and update the relevant status, amounts, eligibility and deadlines,
including the structured `conditions` used by matching. Keep the displayed facts and matching rules
consistent; leave a rule unknown when the official guidance does not establish a reliable constraint.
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

Tests cover peer ID validation and handoff, duplicate-vote prevention, all-history exclusions, missing
history, programme expiry, amount and income boundaries, annual versus total limits, minimum versus
indicative lead times, unknown conditions, literal search, pagination, incomplete exports, conflicting
grant IDs, immutable archives, checksum failures and the cleanup table allowlist.

If refresh fails, inspect the workflow and keep serving the previous active snapshot. For rollback,
download a trusted snapshot release, verify the archive manifest, and restore its previously active
table pointer deliberately. The importer rejects accidental older-observation replacements; it does
not have a broad automatic rollback bypass. Preserve old snapshot archives for future evaluation:
an old award date is not evidence that its record was available before our observation date.
