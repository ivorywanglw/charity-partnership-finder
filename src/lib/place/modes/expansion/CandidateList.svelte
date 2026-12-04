<script lang="ts">
	/**
	 * Boroughs in the higher-need, lower-provision cell. Alphabetical, raw values and sources only:
	 * no score, no rank, no ordering by size.
	 */
	import ProvenanceNote from '#lib/place/ui/ProvenanceNote.svelte';
	import type { Classified } from './bivariate.js';
	import type { ExpansionData, ExpansionRow } from './data.js';
	import { needCountsLabel, needText, provisionShareText, provisionSourceLabel, provisionText } from './format.js';

	let {
		candidates,
		data,
		selectedCode,
		onselect
	}: {
		candidates: Classified<ExpansionRow>[];
		data: ExpansionData;
		selectedCode: string | null;
		onselect: (row: ExpansionRow) => void;
	} = $props();

	const counts = $derived(needCountsLabel(data.indicator));
</script>

<section class="candidates" aria-labelledby="expansion-candidates-title">
	<header>
		<h3 id="expansion-candidates-title">Worth investigating further</h3>
	</header>
	<p class="note">
		Boroughs in the higher-need, lower-provision cell, listed alphabetically. They are not scored or ranked.
		A pattern in the figures is a prompt to look closer: check local plans, existing services and possible
		partners before deciding anything.
	</p>

	{#if candidates.length === 0}
		<p class="empty">No borough falls in the higher-need, lower-provision cell for this need and category.</p>
	{:else}
		<ul>
			{#each candidates as row (row.code)}
				{@const share = provisionShareText(row, data.activity)}
				<li class:selected={row.code === selectedCode}>
					<button
						type="button"
						class="name"
						aria-pressed={row.code === selectedCode}
						onclick={() => onselect(row)}>{row.name}</button
					>
					<dl>
						<dt>Need</dt>
						<dd>
							{data.indicator.label}: {needText(row, data.indicator)}
							{#if counts}<small>{counts}</small>{/if}
						</dd>
						<dt>Provision</dt>
						<dd>
							Local charities tagged {data.activity.label}: {provisionText(row)}
							{#if share}<small>{share}</small>{/if}
						</dd>
						<dt>Counted from</dt>
						<dd>{provisionSourceLabel(row.provision.nationalExcluded)}</dd>
					</dl>
					<ProvenanceNote provenance={data.provenance} />
				</li>
			{/each}
		</ul>
	{/if}
</section>

<style>
	.candidates {
		display: grid;
		gap: 0.5rem;
	}

	header {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		flex-wrap: wrap;
	}

	h3 {
		font-size: 1rem;
	}

	.note,
	.empty {
		margin: 0;
		font-size: 0.8rem;
		color: var(--ink-soft);
	}

	ul {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: 0.45rem;
	}

	li {
		display: grid;
		gap: 0.3rem;
		padding: 0.6rem 0.7rem;
		border: 1px solid var(--line);
		border-radius: var(--radius);
		background: var(--surface-strong);
	}

	li.selected {
		border-color: #fdba74;
		background: var(--focus-soft);
	}

	button.name {
		justify-self: start;
		padding: 0;
		border: 0;
		background: transparent;
		color: var(--accent-ink);
		font-size: 0.92rem;
		font-weight: 700;
		text-decoration: underline;
		text-underline-offset: 0.15em;
	}

	button.name:hover:not(:disabled) {
		background: transparent;
		color: var(--accent);
	}

	dl {
		display: grid;
		grid-template-columns: auto 1fr;
		gap: 0.1rem 0.6rem;
		margin: 0;
		font-size: 0.8rem;
	}

	dt {
		color: var(--mute);
		font-weight: 600;
	}

	dd {
		margin: 0;
		color: var(--ink);
		font-variant-numeric: tabular-nums;
	}

	dd small {
		display: block;
		color: var(--mute);
		font-size: 0.74rem;
	}
</style>
