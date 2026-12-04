# Place inputs for partnership matching

This folder gives the Collaborate tab's matcher (`src/lib/collaborate/match.ts`, on `frontend-design-polish`) real Place data. It computes **inputs only, never a score**. The criteria, weights and score stay in `match.ts`; there is no second matrix or scoring here.

| File | What it does |
|---|---|
| `inputs.ts` | `communityNeed()` and the evidence providers for the "why" chips |
| `need-indicators.ts` | Human-authored table: UK-CAT category → relevant need indicators (owner TBC) |
| `map.ts` | `showPairOnMap()` and `clearPairOnMap()` |

Everything reads the static loaders in `src/lib/place/real/` and takes an optional `fetchFn` (pass SvelteKit's `fetch` in a load function).

## Community needs alignment

`communityNeed(focus, partner, fetchFn?)` takes two `CharityRef`s (name and number) and returns:

- `level`: `1`, `0.5` or `0` (the same scale as `Level` in `match.ts`), or `null` with a `reason` when the data cannot support a level. It never guesses.
- `evidence`: plain sentences, starting with the method.
- `provenance`: the indicator and register sources used.

The method works from the London boroughs both charities declare in the register (`getCharityProfile().areas`; "Throughout London" counts as every borough). For each shared borough, it looks up the real borough value of each indicator mapped to either charity's UK-CAT categories. It then places that value in thirds across the London boroughs that have one.

| Level | Meaning |
|---|---|
| 1 | A relevant indicator is in the top third in a shared borough |
| 0.5 | Middle third, or some values are missing |
| 0 | Bottom third, or no borough declared by both |
| `null` | No register profile, no mapped indicator, or no value at all |

### Wiring it into `match.ts` once the branches meet

Today `assess()` sets `need` to a fixed `0.5`, with the reason "Illustrative until Place needs data is connected". To replace that:

1. Where the Compare tab builds each peer's `Org`, await `communityNeed(focusRef, peerRef, fetch)`. The loaders cache files, so many peers share the same fetches.
2. Add an optional `need?: CommunityNeedInput` field to `Org`, and pass the result on the peer.
3. In `assess()`, use the level when there is one:

   ```ts
   const n = peer.need;
   const need: Level = n && n.level !== null ? n.level : 0.5;
   reasons.need = !n
   	? 'Illustrative until Place needs data is connected'
   	: n.level === null
   		? `Not assessed: ${n.reason}`
   		: n.evidence.slice(1).join(' ');
   ```

   When `level` is `null`, keep the criterion visibly marked "Not assessed" rather than presenting the default as a finding. Show `n.provenance` with `ProvenanceNote`.

## Evidence for the "why" chips

Each fact carries a `status` and `provenance`:

| Function | Status | Source |
|---|---|---|
| `sharedBoroughs(a, b)` | documented | Declared areas of operation in the register |
| `commonFunders(a, b)` | documented | 360Giving awards via GrantNav (wraps `real/funders.ts`), matched on charity number |
| `sharedTrusteeCount(a, b)` | documented if matched by trustee ID, inferred if by name match | Register, **counts only**, never names or IDs |
| `nearbyServices(partner)` | inferred, with a confidence | Open Sessions only (no Kingston or Hounslow listings) |

**Funding together.** On `frontend-design-polish`, "Funding together" lives in the Funders tab (`src/lib/collaborate/funding.ts`). Its `warmRoutes()` matches funders to the pair by recipient name, so those matches are only inferred. Once the branches meet, `warmRoutes()` can call `commonFunders(a, b)` instead. That gives ID-based, documented matches from the same 360Giving data.

## Map

`showPairOnMap(focus, partner, { status, weight })` publishes a line layer and a points layer with `place.setLayers('collaborate', …)`. Each end is an Open Sessions service location when one is matched, otherwise the centre of a borough the charity declares. A registered address is never used. If a charity has neither, nothing is published and the result says why. Call `clearPairOnMap()` on unmount.
