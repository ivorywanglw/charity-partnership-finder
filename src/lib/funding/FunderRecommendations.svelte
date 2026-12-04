<script lang="ts">
	import type { FunderResult } from '#lib/server/funders.ts';
	import FundingOpportunities from './FundingOpportunities.svelte';
	let { result, unavailable = false }: { result?: FunderResult | null; unavailable?: boolean } = $props();
	const money = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP', maximumFractionDigits: 0 });
</script>

<section class="section" aria-label="Potential funders">
	<h2>Who funded these peers?</h2>
	<p class="lede">Explore funders that have supported the organisations found above. <a href="/grants">Browse all grants ↗</a></p>
	{#if unavailable}
		<p class="notice">Funding history is temporarily unavailable. Your peer results are still available.</p>
	{:else if result}
		<p class="muted">{result.matchedPeerIds.length} of {result.peerIds.length} peers have recorded GBP awards in the five years ending {result.observedThrough}. Each supported peer counts once.</p>
		{#if !result.existingFundersExcluded}<p class="notice">Select your registered charity to exclude funders already recorded supporting you.</p>{/if}
		<div class="grid-2">
			{#each result.funders as funder}
				<article class="result">
					<h3>{funder.funderName}</h3>
					<p class="chip ok">Supported {funder.peerCount} of these peers</p>
					<details><summary>See the grant evidence</summary>
						<ul>{#each funder.evidence as grant}<li>
							<strong>{grant.recipient_name}</strong> · {money.format(grant.amount)} · {grant.award_date}
							<a href={grant.source_url} target="_blank" rel="noreferrer">Source ↗</a>
						</li>{/each}</ul>
						<p class="muted">Latest award for each peer. Records use the publisher's recipient names and identifiers.</p>
					</details>
					<FundingOpportunities programmes={funder.opportunities} serverTime={result.checkedAt} />
				</article>
			{:else}<p class="notice">No new funder connections found for these peers in the available history. Try other peers or browse the grant library.</p>{/each}
		</div>
		<p class="muted">These are leads to investigate, not a probability of funding. History covers the London GrantNav export; absence of a record does not mean an organisation received no funding.</p>
	{/if}
</section>
