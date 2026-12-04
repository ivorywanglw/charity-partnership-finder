<script lang="ts">
	/** Quantile legend with value ranges, area counts and a separate "No data" swatch. */
	import type { AreaLevel } from '#lib/place/types.js';
	import { NO_DATA_COLOR, type Classification } from './classing.js';
	import type { IndicatorUnit } from './data.js';
	import { areaCount, formatRange } from './format.js';

	let {
		classes,
		unit,
		measure,
		level,
		lowerIsWorse = false
	}: {
		classes: Classification;
		unit: IndicatorUnit;
		measure: string;
		level: AreaLevel;
		/** The palette runs dark to light because a lower value is worse (e.g. 1 = most deprived). */
		lowerIsWorse?: boolean;
	} = $props();

	const uid = $props.id();
</script>

<figure class="legend" aria-labelledby="{uid}-title">
	<figcaption id="{uid}-title">
		<span class="legend-title">Map key</span>
		<span class="legend-measure">{measure}</span>
	</figcaption>
	<ul>
		{#each classes.bins as bin (bin.index)}
			<li>
				<span class="swatch" style:background={bin.color} aria-hidden="true"></span>
				<span class="range">{formatRange(bin.min, bin.max, unit)}</span>
				<span class="count">{areaCount(bin.count, level)}</span>
			</li>
		{/each}
		<li class="no-data">
			<span class="swatch" style:background={NO_DATA_COLOR} aria-hidden="true"></span>
			<span class="range">No data</span>
			<span class="count">{areaCount(classes.noDataCount, level)}</span>
		</li>
	</ul>
	<p class="note">
		{classes.bins.length}
		{classes.bins.length === 1 ? 'group' : 'groups'} with about the same number of areas each (quantiles).
		{lowerIsWorse
			? 'Darker means a lower value, which for this indicator means more deprived.'
			: 'Darker means a higher value.'}
		No data means suppressed, missing or not published, not zero.
	</p>
</figure>

<style>
	.legend {
		margin: 0;
		padding: 0.6rem 0.7rem;
		border: 1px solid var(--line);
		border-radius: var(--radius);
		background: var(--surface-strong);
	}
	figcaption {
		display: flex;
		flex-wrap: wrap;
		gap: 0.1rem 0.5rem;
		align-items: baseline;
		margin-bottom: 0.4rem;
	}
	.legend-title {
		font-size: 0.66rem;
		font-weight: 700;
		letter-spacing: 0.05em;
		text-transform: uppercase;
		color: var(--mute);
	}
	.legend-measure {
		font-size: 0.78rem;
		color: var(--ink-soft);
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: 0.2rem;
	}
	li {
		display: grid;
		grid-template-columns: 1.6rem 1fr auto;
		gap: 0.5rem;
		align-items: center;
		font-size: 0.8rem;
		font-variant-numeric: tabular-nums;
	}
	.swatch {
		width: 1.6rem;
		height: 0.8rem;
		border-radius: 0.2rem;
		border: 1px solid rgba(15, 47, 44, 0.12);
	}
	.no-data {
		margin-top: 0.2rem;
		padding-top: 0.3rem;
		border-top: 1px dashed var(--line-strong);
	}
	.no-data .range {
		font-style: italic;
		color: var(--ink-soft);
	}
	.count {
		color: var(--mute);
		font-size: 0.74rem;
	}
	.note {
		margin: 0.45rem 0 0;
		font-size: 0.72rem;
		color: var(--mute);
		line-height: 1.4;
	}
</style>
