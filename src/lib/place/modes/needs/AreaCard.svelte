<script lang="ts">
	/** The selected area: its indicator value with numerator and denominator, and listed services. */
	import IllustrativeBadge from '#lib/place/ui/IllustrativeBadge.svelte';
	import type { SelectedArea } from '#lib/place/types.js';
	import type { AreaValue, Indicator, ProvisionRow } from './data.js';
	import { BASIS_LABEL, LEVEL_SINGULAR, describeValue, formatCount, formatFraction, formatValue } from './format.js';

	let {
		area,
		indicator,
		row,
		noRowReason,
		boroughRow,
		london,
		provisionRow,
		activityLabel,
		onClear
	}: {
		area: SelectedArea;
		indicator: Indicator;
		/** This area's value at its own level, or null when it has none here. */
		row: AreaValue | null;
		/** Shown when `row` is null. */
		noRowReason: string;
		/** The parent borough, for an LSOA. */
		boroughRow: AreaValue | null;
		london: { numerator: number; denominator: number; value: number | null } | null;
		provisionRow: ProvisionRow | null;
		activityLabel: string;
		onClear: () => void;
	} = $props();

	const uid = $props.id();
</script>

<article class="area-card" aria-labelledby="{uid}-title">
	<header>
		<div>
			<p class="kicker">Selected · {LEVEL_SINGULAR[area.level]}</p>
			<h4 id="{uid}-title">{area.name}</h4>
		</div>
		<IllustrativeBadge compact />
	</header>

	<div class="figure">
		<span class="label">{indicator.label}</span>
		{#if row && row.value !== null}
			<span class="value">{formatValue(row.value, indicator.unit)}</span>
			<span class="fraction">{formatFraction(row.numerator, row.denominator, indicator.denominator_label)}</span>
		{:else if row}
			<span class="value nodata">No data</span>
			<span class="fraction">Missing or suppressed for this area.</span>
		{:else}
			<span class="value nodata">No data</span>
			<span class="fraction">{noRowReason}</span>
		{/if}
	</div>

	<dl>
		{#if area.level === 'lsoa' && boroughRow}
			<div>
				<dt>{boroughRow.name} (borough)</dt>
				<dd>{describeValue(boroughRow, indicator)}</dd>
			</div>
		{/if}
		{#if london}
			<div>
				<dt>London</dt>
				<dd>{describeValue(london, indicator)}</dd>
			</div>
		{/if}
		<div>
			<dt>Listed services: {activityLabel}</dt>
			<dd>
				{#if provisionRow}
					<span class:nodata={provisionRow.count === null}>{formatCount(provisionRow.count)}</span>
					{#if area.level === 'lsoa'}in {provisionRow.name}, counted for the whole borough{/if}
					<span class="basis">Basis: {BASIS_LABEL[provisionRow.basis]}</span>
				{:else}
					<span class="nodata">No data</span>
				{/if}
			</dd>
		</div>
	</dl>

	<p class="prompt">
		A high value beside few listed services makes an area worth investigating further. Check with local partners
		and other sources before drawing conclusions.
	</p>
	<button type="button" class="ghost clear" onclick={onClear}>Clear selection</button>
</article>

<style>
	.area-card {
		display: grid;
		gap: 0.5rem;
		padding: 0.7rem 0.75rem;
		border: 1px solid #a5f3fc;
		border-radius: var(--radius);
		background: linear-gradient(165deg, #ffffff 0%, #ecfeff 100%);
	}
	header {
		display: flex;
		justify-content: space-between;
		gap: 0.5rem;
		align-items: flex-start;
	}
	.kicker {
		margin: 0;
		font-size: 0.66rem;
		font-weight: 700;
		letter-spacing: 0.05em;
		text-transform: uppercase;
		color: var(--mute);
	}
	h4 {
		margin: 0.1rem 0 0;
		font-family: 'Newsreader', Georgia, serif;
		font-size: 1.05rem;
		font-weight: 600;
		line-height: 1.2;
	}
	.figure {
		display: grid;
		gap: 0.05rem;
	}
	.label {
		font-size: 0.74rem;
		color: var(--ink-soft);
	}
	.value {
		font-size: 1.35rem;
		font-weight: 700;
		font-variant-numeric: tabular-nums;
		color: var(--accent-ink);
	}
	.fraction {
		font-size: 0.78rem;
		color: var(--ink-soft);
	}
	.nodata {
		font-style: italic;
		color: var(--mute);
		font-weight: 600;
	}
	dl {
		margin: 0;
		display: grid;
		gap: 0.35rem;
	}
	dl div {
		display: grid;
		gap: 0.05rem;
	}
	dt {
		font-size: 0.7rem;
		font-weight: 700;
		color: var(--mute);
	}
	dd {
		margin: 0;
		font-size: 0.8rem;
		font-variant-numeric: tabular-nums;
	}
	.basis {
		display: block;
		font-size: 0.72rem;
		color: var(--mute);
	}
	.prompt {
		margin: 0;
		font-size: 0.74rem;
		color: var(--ink-soft);
		line-height: 1.4;
	}
	.clear {
		justify-self: start;
		font-size: 0.78rem;
		padding: 0.3rem 0.5rem;
	}
</style>
