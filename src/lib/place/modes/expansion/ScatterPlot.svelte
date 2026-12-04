<script lang="ts">
	/**
	 * Scatter plot: one dot per borough, provision per 10,000 residents across, need up.
	 * The 3x3 background matches the bivariate legend. Hover or focus shows raw values; click selects.
	 * A value far beyond the rest (e.g. the City of London, with a small resident population) is drawn
	 * at the edge and named below, so it does not squash the other boroughs. Class breaks use every value.
	 */
	import { BIVARIATE_COLORS, bivariateColor, bivariateLabel, type Breaks, type Classified } from './bivariate.js';
	import type { Activity, ExpansionRow, NeedIndicator } from './data.js';
	import { formatNeedTick, formatNeedValue, formatPer10k, needText, provisionText } from './format.js';
	import { SELECTED_COLOR } from './layers.js';
	import { axisCap, linear, niceDomain } from './scale.js';

	let {
		rows,
		indicator,
		activity,
		needBreaks,
		provisionBreaks,
		selectedCode,
		onselect
	}: {
		rows: Classified<ExpansionRow>[];
		indicator: NeedIndicator;
		activity: Activity;
		needBreaks: Breaks | null;
		provisionBreaks: Breaks | null;
		selectedCode: string | null;
		onselect: (row: ExpansionRow) => void;
	} = $props();

	const W = 360;
	const H = 270;
	const M = { top: 12, right: 14, bottom: 42, left: 54 };

	const plotted = $derived(rows.filter((r) => r.cell !== null));
	const missing = $derived(rows.filter((r) => r.cell === null));

	const xOf = (r: ExpansionRow) => r.provision.per10k ?? 0;
	const yOf = (r: ExpansionRow) => r.need.value ?? 0;
	const xs = $derived(plotted.map(xOf));
	const ys = $derived(plotted.map(yOf));

	const x = $derived(niceDomain(0, axisCap(xs) ?? Math.max(0, ...xs), 4));
	const y = $derived(niceDomain(Math.min(...ys), axisCap(ys) ?? Math.max(...ys), 4));
	const sx = $derived(linear(x.domain, [M.left, W - M.right]));
	const sy = $derived(linear(y.domain, [H - M.bottom, M.top]));
	const yStep = $derived(y.ticks.length > 1 ? y.ticks[1] - y.ticks[0] : 1);

	const clamp = (v: number, [lo, hi]: [number, number]) => Math.min(hi, Math.max(lo, v));
	const px = (r: ExpansionRow) => sx(clamp(xOf(r), x.domain));
	const py = (r: ExpansionRow) => sy(clamp(yOf(r), y.domain));

	/** Boroughs beyond the plotted range: drawn at the edge with a dashed outline and named below. */
	const offScale = $derived(plotted.filter((r) => xOf(r) > x.domain[1] || yOf(r) > y.domain[1]));
	const offScaleCodes = $derived(new Set(offScale.map((r) => r.code)));

	const xEdges = $derived(
		provisionBreaks
			? [x.domain[0], clamp(provisionBreaks[0], x.domain), clamp(provisionBreaks[1], x.domain), x.domain[1]]
			: null
	);
	const yEdges = $derived(
		needBreaks ? [y.domain[0], clamp(needBreaks[0], y.domain), clamp(needBreaks[1], y.domain), y.domain[1]] : null
	);

	let hovered = $state<Classified<ExpansionRow> | null>(null);
	const tip = $derived(
		hovered && hovered.provision.per10k !== null && hovered.need.value !== null
			? { row: hovered, left: px(hovered) / W, top: py(hovered) / H }
			: null
	);

	function onkey(e: KeyboardEvent, row: ExpansionRow) {
		if (e.key === 'Enter' || e.key === ' ') {
			e.preventDefault();
			onselect(row);
		}
	}
</script>

<p class="axes-note">
	Up: {indicator.label}. Across: local charities tagged {activity.label} (UK-CAT {activity.code}) per 10,000
	residents.
</p>
<div class="scatter">
	<svg
		viewBox="0 0 {W} {H}"
		role="group"
		aria-label="Scatter plot of {indicator.label.toLowerCase()} against local charities tagged {activity.label.toLowerCase()} per 10,000 residents, one dot per borough. Use the table view for the same values as text."
	>
		{#if xEdges && yEdges}
			<g aria-hidden="true">
				{#each [0, 1, 2] as need (need)}
					{#each [0, 1, 2] as provision (provision)}
						<rect
							x={sx(xEdges[provision])}
							y={sy(yEdges[need + 1])}
							width={Math.max(0, sx(xEdges[provision + 1]) - sx(xEdges[provision]))}
							height={Math.max(0, sy(yEdges[need]) - sy(yEdges[need + 1]))}
							fill={BIVARIATE_COLORS[need][provision]}
							opacity="0.3"
						/>
					{/each}
				{/each}
				{#each [xEdges[1], xEdges[2]] as v, i (i)}
					<line class="break" x1={sx(v)} x2={sx(v)} y1={M.top} y2={H - M.bottom} />
				{/each}
				{#each [yEdges[1], yEdges[2]] as v, i (i)}
					<line class="break" x1={M.left} x2={W - M.right} y1={sy(v)} y2={sy(v)} />
				{/each}
			</g>
		{/if}

		<g class="axis" aria-hidden="true">
			<line x1={M.left} x2={W - M.right} y1={H - M.bottom} y2={H - M.bottom} />
			<line x1={M.left} x2={M.left} y1={M.top} y2={H - M.bottom} />
			{#each x.ticks as t (t)}
				<text x={sx(t)} y={H - M.bottom + 14} text-anchor="middle">{formatPer10k(t).replace(/\.0$/, '')}</text>
			{/each}
			{#each y.ticks as t (t)}
				<text x={M.left - 6} y={sy(t) + 3.5} text-anchor="end">{formatNeedTick(t, indicator, yStep)}</text>
			{/each}
			<text class="title" x={(M.left + W - M.right) / 2} y={H - 6} text-anchor="middle"
				>Provision per 10,000 residents →</text
			>
			<text
				class="title"
				transform="translate(12 {(M.top + H - M.bottom) / 2}) rotate(-90)"
				text-anchor="middle">Need →</text
			>
		</g>

		{#each plotted as row (row.code)}
			{@const selected = row.code === selectedCode}
			{@const off = offScaleCodes.has(row.code)}
			<circle
				class="dot"
				class:selected
				class:off
				cx={px(row)}
				cy={py(row)}
				r={selected ? 7 : 5}
				fill={bivariateColor(row.cell)}
				stroke={selected ? SELECTED_COLOR : '#0f2f2c'}
				stroke-width={selected ? 2.5 : 0.8}
				role="button"
				tabindex="0"
				aria-pressed={selected}
				aria-label="{row.name}. {bivariateLabel(row.cell)}. Need {needText(row, indicator)}. Provision {provisionText(
					row
				)}.{off ? ' Off the scale, drawn at the edge.' : ''}"
				onclick={() => onselect(row)}
				onkeydown={(e) => onkey(e, row)}
				onpointerenter={() => (hovered = row)}
				onpointerleave={() => (hovered = null)}
				onfocus={() => (hovered = row)}
				onblur={() => (hovered = null)}
			/>
		{/each}
	</svg>

	{#if tip}
		<div
			class="tip"
			class:flip={tip.left > 0.6}
			class:below={tip.top < 0.3}
			style:left="{tip.left * 100}%"
			style:top="{tip.top * 100}%"
			aria-hidden="true"
		>
			<strong>{tip.row.name}</strong>
			<span class="cell-label">{bivariateLabel(tip.row.cell)}</span>
			<span>Need: {needText(tip.row, indicator)}</span>
			<span>Provision: {provisionText(tip.row)}</span>
		</div>
	{/if}
</div>

{#if offScale.length}
	<p class="missing">
		Off the scale, drawn at the edge with a dashed outline:
		{offScale
			.map(
				(r) =>
					`${r.name} (${formatPer10k(r.provision.per10k)} per 10,000 residents; need ${formatNeedValue(r.need.value, indicator)})`
			)
			.join('; ')}. Still classified with every other borough.
	</p>
{/if}
{#if missing.length}
	<p class="missing">
		Not plotted, No data: {missing.map((r) => r.name).join(', ')}.
	</p>
{/if}

<style>
	.scatter {
		position: relative;
	}

	.axes-note {
		margin: 0;
		font-size: 0.76rem;
		color: var(--ink-soft);
	}

	.dot.off {
		stroke-dasharray: 2 1.5;
	}

	svg {
		display: block;
		width: 100%;
		height: auto;
		overflow: visible;
		font-family: inherit;
	}

	.break {
		stroke: var(--mute);
		stroke-width: 0.8;
		stroke-dasharray: 3 3;
	}

	.axis line {
		stroke: var(--line-strong);
	}

	.axis text {
		font-size: 10.5px;
		fill: var(--mute);
		font-variant-numeric: tabular-nums;
	}

	.axis text.title {
		font-size: 10.5px;
		font-weight: 700;
		fill: var(--ink-soft);
	}

	.dot {
		cursor: pointer;
		transition: r 140ms var(--ease);
	}

	.dot:hover {
		stroke-width: 2;
	}

	.dot:focus {
		outline: none;
	}

	.dot:focus-visible {
		stroke: var(--accent);
		stroke-width: 3;
	}

	.tip {
		position: absolute;
		z-index: 2;
		transform: translate(-12%, calc(-100% - 10px));
		display: grid;
		gap: 0.1rem;
		max-width: 17rem;
		width: max-content;
		padding: 0.45rem 0.6rem;
		border: 1px solid var(--line-strong);
		border-radius: var(--radius);
		background: var(--surface-strong);
		box-shadow: var(--shadow);
		font-size: 0.76rem;
		color: var(--ink-soft);
		pointer-events: none;
	}

	.tip.flip {
		transform: translate(-88%, calc(-100% - 10px));
	}

	.tip.below {
		transform: translate(-12%, 12px);
	}

	.tip.flip.below {
		transform: translate(-88%, 12px);
	}

	.tip strong {
		color: var(--ink);
	}

	.cell-label {
		font-weight: 600;
	}

	.missing {
		margin: 0.35rem 0 0;
		font-size: 0.76rem;
		color: var(--mute);
	}
</style>
