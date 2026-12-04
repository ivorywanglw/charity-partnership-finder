<script lang="ts">
	/** One-line source note with expandable details (publisher, licence, date, resolution, evidence type). */
	import type { Provenance } from '../types.js';
	import IllustrativeBadge from './IllustrativeBadge.svelte';

	let { provenance }: { provenance: Provenance | Provenance[] } = $props();
	const items = $derived(Array.isArray(provenance) ? provenance : [provenance]);
	const evidence: Record<string, string> = {
		administrative_count: 'Administrative count',
		survey_estimate: 'Survey estimate',
		modelled_estimate: 'Modelled estimate',
		composite_index: 'Composite index',
		reference_geography: 'Reference geography',
		directory_listing: 'Directory listing',
		registered_address: 'Registered address',
		illustrative: 'Illustrative'
	};
</script>

<details class="provenance">
	<summary>
		Source: {items.map((p) => p.publisher).join('; ')}
		{#if items.some((p) => p.evidence_type === 'illustrative')}<IllustrativeBadge compact />{/if}
	</summary>
	<dl>
		{#each items as p (p.source_id)}
			<dt>{p.title}</dt>
			<dd>
				{evidence[p.evidence_type] ?? p.evidence_type} · {p.resolution} · as of {p.as_of}
				{#if p.licence !== 'n/a'}· {p.licence}{/if}
				{#if p.source_url}· <a href={p.source_url} rel="noopener noreferrer" target="_blank">source</a>{/if}
				{#if p.attribution}<br /><small>{p.attribution}</small>{/if}
			</dd>
		{/each}
	</dl>
</details>

<style>
	.provenance {
		font-size: 0.75rem;
		color: #475569;
	}
	.provenance summary {
		cursor: pointer;
		display: flex;
		gap: 0.4rem;
		align-items: center;
	}
	dl {
		margin: 0.35rem 0 0;
	}
	dt {
		font-weight: 600;
	}
	dd {
		margin: 0 0 0.35rem;
	}
</style>
