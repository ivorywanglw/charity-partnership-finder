# Suggest potential collaborators

Status: design proposal, not built. It depends on Place Intelligence (`docs/specs/place-intelligence.md`, spec revision 4) and the funder module (`feat/funder-data-updates`).

## Problem

Peer search finds charities that look like yours, with the same purpose, size and location. A charity looking for a partner usually wants the opposite: someone who does something different for the same people in the same place, or who fills a gap next to them. Today the workspace has no way to show that.

## Idea

A **Collaborate** panel in the workspace. For a focus charity it lists other London charities worth talking to, grouped by *why* they could fit. Every suggestion shows the evidence behind it. There is no single collaboration score and no ranked league table, matching the Place rule for expansion candidates: suggestions are "worth investigating further", never a verdict.

## Who it is for

- A charity manager looking for a delivery partner, a co-applicant for a grant, or a referral route.
- A funder or infrastructure body (CVS) spotting where two organisations could join up.

## Reasons to suggest a charity (signals)

Each suggestion carries one or more reasons. Each reason is labelled with the relationship status already defined in the Place data model: **documented** (from a register or grant record), **calculated** (derived from published data with a stated method) or **inferred** (a name or text match with a confidence value).

| Reason | What it means | Source in Place / existing data | Status |
|---|---|---|---|
| **Same area, different work** | Works in the same borough(s) as you, on an activity that sits next to yours (e.g. food bank ↔ debt advice). | Organisations (declared operating areas, UK-CAT tags) + a human-authored *complementary activities* table | calculated |
| **Fills a gap where you work** | In a borough where the need you address is high and relevant provision is low (top-right of the bivariate need × provision map), this charity provides the missing activity. | Borough provision, need indicators, need ↔ activity mapping | calculated |
| **Services you could refer to** | Its listed services sit near yours and serve an overlapping group (age, eligibility). | Services (ORUK internal format: Open Sessions, CQC; Kingston/Hounslow internal only) | inferred (name/website match with confidence) |
| **Funded by the same funders** | Received grants from funders who also fund you. A natural co-applicant. | Grants (funder module D1 grant library, last 5 years by default) | documented |
| **Already connected through the board** | Shares one or more trustees with you. Shown as a count only, never names. | Relationships (shared-trustee edge count) | documented, count only |
| **Local hub nearby** | A CVS or community foundation covering your borough that can broker introductions. | NAVCA members, UK Community Foundations | documented |

National charities are hidden by default, as in Place.

## What is never used

- Trustee names or IDs (counts only).
- A composite or weighted score. Ordering inside a group is by the group's own raw value (e.g. number of shared funders, distance), stated in the UI.
- Registered addresses as a proxy for where a charity works. Location comes from declared operating areas or service locations.
- Kingston and Hounslow service data in anything shown to users, until those councils agree to publish.

## Interface

Placement (names in the sketch below are illustrative): a **Collaborate** tab in the workspace beside Compare and Trustees, and a "Find partners" action on the focus charity in the map dock.

```
Collaborate with  [Food For All Africa UK ▾]     Borough [Tower Hamlets ▾]   Period [last 5 yrs ▾]

Same area, different work (6)                                  calculated
  ┌───────────────────────────────────────────────┐
  │ Money Advice East        Tower Hamlets · 0.8 mi │
  │ Debt advice  ← complements → Food poverty      │
  │ Why: both declare Tower Hamlets; debt advice   │
  │      is listed as complementary to food (src)  │
  │ [Add to shortlist] [Profile] [Show on map]     │
  └───────────────────────────────────────────────┘

Fills a gap where you work (3)                                 calculated
  Tower Hamlets: fuel poverty high (top third), energy-advice provision low
  (bottom third) · tertile breaks across London · sources

Funded by the same funders (4)                                 documented
  City Bridge Foundation, Trust for London · 2021–2025 · 360Giving

Already connected through the board (1)                        documented
  1 shared trustee (count only)

These are documented or calculated relationships. They do not imply trust,
endorsement, acquaintance or access to funding.
```

- Each card has its reasons as chips coloured by status (documented / calculated / inferred), with a source link on each.
- **Show on map** draws the suggestion and a line to the focus charity on the existing PeerMap, using the Place network layer.
- **Add to shortlist** reuses the Compare shortlist, so suggestions can be compared side by side and passed to Funders as co-applicants.
- Every group has an equivalent table with CSV export (Place interface rule).
- Empty state: "No suggestions in this group for Tower Hamlets. Try another borough or widen the period."

## Data additions

Place already defines a `service complementarity` relationship type. Two small additions are needed:

1. **Complementary activities table**: human-authored, published, shown in the UI. It pairs UK-CAT tags that commonly work together (e.g. food poverty ↔ debt advice, homelessness ↔ mental health, older people ↔ transport), with a one-line rationale and an owner. Same governance as the need ↔ activity mapping.
2. **Collaboration suggestions view**: built in the pipeline from the existing Relationships, Organisations, Borough provision and Grants tables. It is stored in D1 as a versioned `place_*` table, keyed by focus charity, borough and reason. It holds raw values and evidence references only, with no score.

## Privacy and fairness

- Trustee links are counts. The trustee privacy rules already in the workspace (names hidden by default, name matches marked as possible) do not apply here, because no names are shown at all.
- Suggestions are about organisations, not people.
- Copy avoids "recommended" and "best partner". The group headings explain the reason instead.
- Small charities are not filtered out by size. A size filter is available, off by default.

## Sequencing

1. Complementary activities table and the "Same area, different work" group: needs Organisations and declared operating areas only.
2. "Fills a gap where you work": needs Borough provision and need indicators.
3. "Funded by the same funders": waits for `feat/funder-data-updates` to merge (same dependency as the Place common-funder tickets).
4. "Already connected through the board": reuses the shared-trustee edge counts.
5. "Services you could refer to" and "Local hub nearby": after the ORUK and NAVCA layers.

## Testing

- Pipeline: given fixture organisations in two boroughs with complementary tags, the view lists each as the other's suggestion with the right reason and evidence, and lists no national charity unless the toggle is on.
- No suggestion row contains a trustee name or ID.
- UI: each group renders its reason chips with the correct status label; the disclaimer is always visible; the shortlist action adds to Compare.

## Open questions

- Who owns the complementary activities table, and how is it reviewed?
- Should a charity be able to opt out of appearing as a suggestion (first-party data phase)?
- Is borough the right unit, or should ward-level service areas be used where ORUK polygons exist?
