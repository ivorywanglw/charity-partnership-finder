<script lang="ts">
	/** Small radial graph: this charity in the centre, first degree on the inner ring, second degree outside. */
	import type { CharityRef } from '#lib/place/types.js';
	import type { NetworkResult } from './data.js';
	import {
		STATUS_DASH,
		STATUS_LABELS,
		TYPE_COLORS,
		TYPE_LABELS,
		countText,
		funderNames,
		nodeName,
		radialLayout,
		shortLabel,
		summaryText
	} from './graph.js';

	let {
		result,
		refs,
		centreName
	}: { result: NetworkResult; refs: Map<string, CharityRef>; centreName: string } = $props();

	const uid = $props.id();
	const layout = $derived(radialLayout(result));
	const nodeById = $derived(new Map(result.nodes.map((n) => [n.id, n])));
	const firstCount = $derived(layout.nodes.filter((n) => n.degree === 1).length);
	const secondCount = $derived(layout.nodes.filter((n) => n.degree === 2).length);
	// Labels collide when the rings get crowded; the table view always lists every name.
	const labelFirst = $derived(firstCount <= 14);
	const labelSecond = $derived(firstCount <= 14 && secondCount <= 10);
	const nameOf = (id: string) => (nodeById.get(id) ? nodeName(nodeById.get(id)!, refs) : 'Unnamed charity');
	/** The centre is labelled "This charity" (the title names it) so it never covers the inner ring. */
	const labelFor = (id: string, degree: number) => (degree === 0 ? 'This charity' : nameOf(id));
</script>

<figure class="graph">
	<svg
		viewBox="0 0 {layout.width} {layout.height}"
		role="img"
		aria-labelledby="{uid}-title {uid}-desc"
		preserveAspectRatio="xMidYMid meet"
	>
		<title id="{uid}-title">Network graph for {centreName}</title>
		<desc id="{uid}-desc">{summaryText(result)} The table view lists the same connections.</desc>

		<circle class="ring" cx={layout.cx} cy={layout.cy} r={layout.r1} />
		{#if secondCount}<circle class="ring outer" cx={layout.cx} cy={layout.cy} r={layout.r2} />{/if}

		{#each layout.edges as e (e.id)}
			<line
				x1={e.x1}
				y1={e.y1}
				x2={e.x2}
				y2={e.y2}
				stroke={TYPE_COLORS[e.type]}
				stroke-width={e.width}
				stroke-dasharray={STATUS_DASH[e.status] || undefined}
				stroke-linecap={e.status === 'inferred' ? 'round' : 'butt'}
				class:far={e.degree === 2}
			>
				<title
					>{nameOf(e.edge.source)} and {nameOf(e.edge.target)}: {countText(e.type, e.count)}{e.edge.funders?.length
						? ` (${funderNames(e.edge.funders)})`
						: ''}. {STATUS_LABELS[e.status]}. {e.edge.evidence}.</title
				>
			</line>
		{/each}

		{#each layout.nodes as n (n.id)}
			{@const name = labelFor(n.id, n.degree)}
			<g class="node d{n.degree}" class:outside={!n.inPeerSet && n.degree === 2}>
				<circle cx={n.x} cy={n.y} r={n.r}><title>{n.degree === 0 ? centreName : name}</title></circle>
				{#if n.degree === 0 || (n.degree === 1 && labelFirst) || (n.degree === 2 && labelSecond)}
					<text x={n.labelX} y={n.labelY} text-anchor={n.anchor}
						>{shortLabel(name, 15)}</text
					>
				{/if}
			</g>
		{/each}
	</svg>

	<figcaption class="legend">
		<span class="item label">Relationship</span>
		<span class="item">
			<svg width="22" height="8" aria-hidden="true"
				><line x1="1" y1="4" x2="21" y2="4" stroke={TYPE_COLORS.shared_trustees} stroke-width="3" /></svg
			>{TYPE_LABELS.shared_trustees}
		</span>
		<span class="item">
			<svg width="22" height="8" aria-hidden="true"
				><line x1="1" y1="4" x2="21" y2="4" stroke={TYPE_COLORS.common_funders} stroke-width="3" /></svg
			>{TYPE_LABELS.common_funders}
		</span>
		<span class="item note"
			>Line style shows status (see below). Line width = count. Inner ring: direct. Outer ring: second degree.</span
		>
		{#if !labelFirst || !labelSecond}
			<span class="item note">Some names are hidden for space. Hover a point, or use the table view.</span>
		{/if}
	</figcaption>
</figure>

<style>
	.graph {
		margin: 0;
		display: grid;
		gap: 0.5rem;
	}

	svg[role='img'] {
		width: 100%;
		height: auto;
		max-height: 30rem;
		overflow: visible;
		background: var(--surface-strong, #fff);
		border: 1px solid var(--line, #d5e5e1);
		border-radius: var(--radius, 0.5rem);
	}

	.ring {
		fill: none;
		stroke: var(--line, #d5e5e1);
		stroke-width: 1;
		stroke-dasharray: 2 4;
	}

	line {
		opacity: 0.88;
	}

	line.far {
		opacity: 0.6;
	}

	.node circle {
		stroke-width: 1.5;
	}

	.node.d0 circle {
		fill: var(--accent, #0f766e);
		stroke: var(--accent-ink, #115e59);
	}

	.node.d1 circle {
		fill: #ffffff;
		stroke: var(--accent-ink, #115e59);
	}

	.node.d2 circle {
		fill: var(--panel, #edf7f3);
		stroke: var(--mute, #5b736e);
	}

	.node.outside circle {
		stroke-dasharray: 2 2;
	}

	text {
		font-size: 10.5px;
		font-weight: 500;
		fill: var(--ink-soft, #2f4f4a);
		paint-order: stroke;
		stroke: #ffffff;
		stroke-width: 3px;
		stroke-linejoin: round;
	}

	.node.d0 text {
		font-size: 12px;
		font-weight: 700;
		fill: var(--ink, #0f2f2c);
	}

	.node.d2 text {
		fill: var(--mute, #5b736e);
	}

	.legend {
		display: flex;
		flex-wrap: wrap;
		gap: 0.35rem 0.85rem;
		font-size: 0.75rem;
		color: var(--ink-soft, #2f4f4a);
	}

	.legend .item {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
	}

	.legend .label {
		font-size: 0.68rem;
		font-weight: 700;
		letter-spacing: 0.04em;
		text-transform: uppercase;
		color: var(--mute, #5b736e);
	}

	.legend .note {
		color: var(--mute, #5b736e);
	}
</style>
