<script lang="ts">
	/**
	 * The selected area: its indicator value with numerator and denominator, the borough and London
	 * context, and the borough's provision counts.
	 */
	import type { SelectedArea } from '#lib/place/types.js';
	import type { AreaValue, Measure, ProvisionRow } from './data.js';
	import {
		LEVEL_SINGULAR,
		describeValue,
		formatCount,
		formatFraction,
		formatValue,
		hasFraction,
		noDataReason
	} from './format.js';

	let {
		area,
		label,
		measure,
		row,
		noRowReason,
		boroughRow,
		boroughLabel,
		boroughMeasure,
		london,
		provisionRow,
		activityLabel,
		onClear
	}: {
		area: SelectedArea;
		/** Indicator label at the area's level. */
		label: string;
		measure: Measure;
		/** This area's value at its own level, or null when it has none here. */
		row: AreaValue | null;
		/** Shown when `row` is null. */
		noRowReason: string;
		/** The parent borough, for a ward, MSOA or LSOA. */
		boroughRow: AreaValue | null;
		/** Label and measure of the borough summary (an official summary can be a different measure). */
		boroughLabel: string | null;
		boroughMeasure: Measure | null;
		/** London pooled from borough numerators and denominators; null when the measure is not a rate. */
		london: { numerator: number; denominator: number; value: number | null } | null;
		provisionRow: ProvisionRow | null;
		activityLabel: string;
		onClear: () => void;
	} = $props();

	const uid = $props.id();
</script>

<article class="area-card" aria-labelledby="{uid}-title">
	<header>
		<p class="kicker">Selected · {LEVEL_SINGULAR[area.level]}</p>
		<h4 id="{uid}-title">{area.name}</h4>
	</header>

	<div class="figure">
		<span class="label">{label}</span>
		{#if row && row.value !== null}
			<span class="value">{formatValue(row.value, measure.unit)}</span>
			{#if hasFraction(row, measure)}
				<span class="fraction">
					{formatFraction(row.numerator, row.denominator, measure.denominator_noun)}
				</span>
			{/if}
		{:else if row}
			<span class="value nodata">No data</span>
			<span class="fraction">{noDataReason(row.status, row.note)}</span>
		{:else}
			<span class="value nodata">No data</span>
			<span class="fraction">{noRowReason}</span>
		{/if}
	</div>

	<dl>
		{#if area.level !== 'borough' && boroughRow && boroughMeasure}
			<div>
				<dt>
					{boroughRow.name} (borough){boroughLabel && boroughLabel !== label
						? `: ${boroughLabel}`
						: ''}
				</dt>
				<dd>{describeValue(boroughRow, boroughMeasure)}</dd>
			</div>
		{/if}
		{#if london}
			<div>
				<dt>London (boroughs with data)</dt>
				<dd>{describeValue(london, boroughMeasure ?? measure)}</dd>
			</div>
		{/if}
		<div>
			<dt>Local charities: {activityLabel}</dt>
			<dd>
				{#if provisionRow && provisionRow.count !== null}
					{formatCount(provisionRow.count)}
					{#if provisionRow.total !== null}<span class="of">
							of {formatCount(provisionRow.total)} local charities
						</span>{/if}
					{#if area.level !== 'borough'}<span class="basis">
							in {provisionRow.name}, counted for the whole borough
						</span>{/if}
				{:else}
					<span class="nodata">No data</span>
				{/if}
			</dd>
		</div>
		{#if provisionRow && provisionRow.sessions !== null}
			<div>
				<dt>Open Sessions physical activity sessions</dt>
				<dd>
					{formatCount(provisionRow.sessions)}
					{#if area.level !== 'borough'}<span class="basis">in {provisionRow.name}</span>{/if}
				</dd>
			</div>
		{/if}
	</dl>

	<p class="prompt">
		A high value beside few local charities makes an area worth investigating further. Check with
		local partners and other sources before drawing conclusions: absence from these lists is not
		absence from the community.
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
		display: grid;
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
	.of {
		color: var(--ink-soft);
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
