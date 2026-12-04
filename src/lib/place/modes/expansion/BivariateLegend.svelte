<script lang="ts">
	/** 3x3 bivariate legend (need up, provision across) with plain-language labels and the tertile breaks. */
	import {
		BIVARIATE_COLORS,
		NO_DATA_COLOR,
		bivariateLabel,
		isCandidateCell,
		type Breaks,
		type Tercile
	} from './bivariate.js';
	import type { NeedIndicator } from './data.js';
	import { formatNeedValue, formatPer10k } from './format.js';

	let {
		needBreaks,
		provisionBreaks,
		indicator,
		provisionLabel
	}: {
		needBreaks: Breaks | null;
		provisionBreaks: Breaks | null;
		indicator: NeedIndicator;
		/** What is counted, e.g. "Local charities tagged Health". */
		provisionLabel: string;
	} = $props();

	const HIGH_TO_LOW: Tercile[] = [2, 1, 0];
	const LOW_TO_HIGH: Tercile[] = [0, 1, 2];

	const description =
		'Bivariate legend. Rows show need from higher at the top to lower at the bottom; columns show provision from lower on the left to higher on the right. The top-left cell, higher need and lower provision, marks boroughs worth investigating further. Grey means No data.';
</script>

<figure class="legend">
	<div class="square" role="img" aria-label={description}>
		<span class="axis y" aria-hidden="true">Need →</span>
		<div class="grid" aria-hidden="true">
			{#each HIGH_TO_LOW as need (need)}
				{#each LOW_TO_HIGH as provision (provision)}
					{@const cell = { need, provision }}
					<span
						class="cell"
						class:candidate={isCandidateCell(cell)}
						style:background={BIVARIATE_COLORS[need][provision]}
						title={bivariateLabel(cell)}
					></span>
				{/each}
			{/each}
		</div>
		<span class="axis x" aria-hidden="true">Provision →</span>
	</div>
	<div class="keys">
		<p class="key">
			<span class="cell candidate" style:background={BIVARIATE_COLORS[2][0]} aria-hidden="true"></span>
			Higher need, lower provision: worth investigating further
		</p>
		<p class="key">
			<span class="cell" style:background={BIVARIATE_COLORS[2][2]} aria-hidden="true"></span>
			Higher need, higher provision
		</p>
		<p class="key">
			<span class="cell" style:background={BIVARIATE_COLORS[0][0]} aria-hidden="true"></span>
			Lower need, lower provision
		</p>
		<p class="key">
			<span class="cell nodata" style:background={NO_DATA_COLOR} aria-hidden="true"></span>
			No data (missing need or provision, not zero)
		</p>
	</div>
	<figcaption class="breaks">
			Classes are thirds (tertiles) across London boroughs with data.
			{#if needBreaks}
				{indicator.label}: lower up to {formatNeedValue(needBreaks[0], indicator)}, middle up to
				{formatNeedValue(needBreaks[1], indicator)}, higher above.
			{/if}
			{#if provisionBreaks}
				{provisionLabel} per 10,000 residents: lower up to {formatPer10k(provisionBreaks[0])}, middle up to
				{formatPer10k(provisionBreaks[1])}, higher above.
			{/if}
			{#if indicator.higherIsWorse === null}
				{indicator.label} is context, not a measure of need in itself: "higher need" here means a higher value.
			{/if}
	</figcaption>
</figure>

<style>
	.legend {
		display: grid;
		grid-template-columns: auto 1fr;
		gap: 0.85rem;
		align-items: start;
		margin: 0;
	}

	.square {
		display: grid;
		grid-template-columns: auto auto;
		grid-template-rows: auto auto;
		gap: 0.25rem;
	}

	.grid {
		display: grid;
		grid-template-columns: repeat(3, 1.45rem);
		grid-template-rows: repeat(3, 1.45rem);
		gap: 2px;
	}

	.cell {
		display: inline-block;
		width: 1.45rem;
		height: 1.45rem;
		border-radius: 2px;
	}

	.cell.candidate {
		outline: 2px solid var(--ink);
		outline-offset: -2px;
	}

	.axis {
		font-size: 0.68rem;
		font-weight: 700;
		letter-spacing: 0.04em;
		text-transform: uppercase;
		color: var(--mute);
		white-space: nowrap;
	}

	.axis.y {
		writing-mode: vertical-rl;
		transform: rotate(180deg);
		text-align: left;
	}

	.axis.x {
		grid-column: 2;
	}

	.keys {
		display: grid;
		gap: 0.3rem;
		font-size: 0.78rem;
		color: var(--ink-soft);
	}

	.key {
		display: flex;
		align-items: center;
		gap: 0.45rem;
		margin: 0;
	}

	.key .cell {
		width: 0.95rem;
		height: 0.95rem;
		flex: none;
	}

	.key .cell.candidate {
		outline-width: 1.5px;
		outline-offset: -1.5px;
	}

	.breaks {
		grid-column: 1 / -1;
		margin: 0;
		color: var(--mute);
		font-size: 0.74rem;
	}

	@media (max-width: 420px) {
		.legend {
			grid-template-columns: 1fr;
		}
	}
</style>
