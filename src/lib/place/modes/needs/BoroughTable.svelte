<script lang="ts">
	/** Borough summary table: the accessible alternative to the borough map and the paired bars. */
	import type { SelectedArea } from '#lib/place/types.js';
	import type { AreaValue, Indicator, ProvisionRow } from './data.js';
	import { BASIS_LABEL, BASIS_SHORT, aggregateRate, formatCount, formatValue, measureLabel } from './format.js';

	let {
		indicator,
		rows,
		provisionRows,
		activityLabel,
		selectedCode,
		onSelect
	}: {
		indicator: Indicator;
		rows: AreaValue[];
		provisionRows: ProvisionRow[] | null;
		activityLabel: string;
		selectedCode: string | null;
		onSelect: (area: SelectedArea) => void;
	} = $props();

	const uid = $props.id();
	const provisionByCode = $derived(new Map((provisionRows ?? []).map((r) => [r.code, r])));
	const sorted = $derived([...rows].sort((a, b) => a.name.localeCompare(b.name, 'en-GB')));
	const london = $derived(aggregateRate(rows));
</script>

<div class="table-wrap" role="region" aria-labelledby="{uid}-caption">
	<table>
		<caption id="{uid}-caption">
			{indicator.label} and listed services for {activityLabel}, by borough. Illustrative values, not real.
			Listed services are not added up for London: one service can count in several boroughs.
		</caption>
		<thead>
			<tr>
				<th scope="col">Borough</th>
				<th scope="col" class="num">Value <span class="unit">({measureLabel(indicator)})</span></th>
				<th scope="col" class="num">Number</th>
				<th scope="col" class="num">Out of <span class="unit">({indicator.denominator_label})</span></th>
				<th scope="col" class="num">Listed services</th>
				<th scope="col">Counted from</th>
			</tr>
		</thead>
		<tbody>
			{#each sorted as row (row.code)}
				{@const p = provisionByCode.get(row.code)}
				<tr class:active={row.code === selectedCode}>
					<th scope="row">
						<button
							type="button"
							class="area-link"
							aria-pressed={row.code === selectedCode}
							onclick={() => onSelect({ code: row.code, name: row.name, level: 'borough' })}>{row.name}</button
						>
					</th>
					<td class="num" class:nodata={row.value === null}>{formatValue(row.value, indicator.unit)}</td>
					<td class="num" class:nodata={row.numerator === null}>{formatCount(row.numerator)}</td>
					<td class="num" class:nodata={row.denominator === null}>{formatCount(row.denominator)}</td>
					<td class="num" class:nodata={p?.count == null}>{formatCount(p?.count)}</td>
					<td class="basis" title={p ? BASIS_LABEL[p.basis] : undefined}>{p ? BASIS_SHORT[p.basis] : 'No data'}</td>
				</tr>
			{/each}
		</tbody>
		<tfoot>
			<tr>
				<th scope="row">London (boroughs with data)</th>
				<td class="num">{formatValue(london?.value, indicator.unit)}</td>
				<td class="num">{formatCount(london?.numerator)}</td>
				<td class="num">{formatCount(london?.denominator)}</td>
				<td class="num unit">Not added up</td>
				<td></td>
			</tr>
		</tfoot>
	</table>
</div>

<style>
	.table-wrap {
		/* Zero intrinsic width so a wide table scrolls here instead of stretching the panel. */
		width: 0;
		min-width: 100%;
		overflow: auto;
		max-height: 22rem;
		border: 1px solid var(--line);
		border-radius: var(--radius);
		background: var(--surface-strong);
	}
	table {
		width: 100%;
		border-collapse: collapse;
		font-size: 0.76rem;
		font-variant-numeric: tabular-nums;
	}
	caption {
		text-align: left;
		padding: 0.5rem 0.6rem;
		font-size: 0.74rem;
		color: var(--mute);
	}
	th,
	td {
		padding: 0.3rem 0.5rem;
		border-top: 1px solid var(--line);
		text-align: left;
		vertical-align: top;
	}
	thead th {
		position: sticky;
		top: 0;
		background: var(--panel);
		font-size: 0.68rem;
		font-weight: 700;
		color: var(--ink-soft);
		z-index: 1;
	}
	tbody th {
		font-weight: 600;
	}
	tfoot th,
	tfoot td {
		font-weight: 700;
		background: var(--surface);
	}
	.num,
	.basis {
		white-space: nowrap;
	}
	.num {
		text-align: right;
	}
	tbody th {
		min-width: 8rem;
	}
	.nodata {
		font-style: italic;
		color: var(--mute);
	}
	.unit {
		font-weight: 400;
		color: var(--mute);
	}
	tr.active th,
	tr.active td {
		background: var(--accent-soft);
	}
	.area-link {
		background: transparent;
		border: 0;
		padding: 0;
		color: var(--accent-ink);
		font-size: inherit;
		font-weight: 600;
		text-align: left;
		text-decoration: underline;
		text-underline-offset: 0.15em;
	}
	.area-link:hover:not(:disabled) {
		background: transparent;
		color: var(--accent);
	}
</style>
