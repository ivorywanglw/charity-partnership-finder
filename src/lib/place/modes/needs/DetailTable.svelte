<script lang="ts">
	/**
	 * Ward, MSOA or LSOA values for one borough: the accessible alternative to the detailed map.
	 * Need only: provision is compared at borough level.
	 */
	import type { SelectedArea } from '#lib/place/types.js';
	import type { IndicatorValues } from './data.js';
	import {
		LEVEL_PLURAL,
		formatCount,
		formatValue,
		hasFraction,
		measureLabel,
		noDataReason
	} from './format.js';

	let {
		values,
		boroughs,
		boroughCode,
		selectedCode,
		onBoroughChange,
		onSelect
	}: {
		/** Every area at a sub-borough level; the table lists those in `boroughCode`. */
		values: IndicatorValues;
		boroughs: { code: string; name: string }[];
		boroughCode: string;
		selectedCode: string | null;
		onBoroughChange: (code: string) => void;
		onSelect: (area: SelectedArea) => void;
	} = $props();

	const uid = $props.id();
	const measure = $derived(values.measure);
	const plural = $derived(LEVEL_PLURAL[values.level]);
	const boroughName = $derived(
		boroughs.find((b) => b.code === boroughCode)?.name ?? 'this borough'
	);
	const listed = $derived(
		values.rows
			.filter((r) => r.parent_code === boroughCode)
			.sort((a, b) => a.name.localeCompare(b.name, 'en-GB'))
	);
	const fractions = $derived(values.rows.some((r) => hasFraction(r, measure)));
</script>

<div class="detail-table">
	<label class="field" for="{uid}-borough">
		Borough
		<select
			id="{uid}-borough"
			value={boroughCode}
			onchange={(e) => onBoroughChange(e.currentTarget.value)}
		>
			{#each boroughs as b (b.code)}
				<option value={b.code}>{b.name}</option>
			{/each}
		</select>
	</label>
	<p class="hint">
		This data covers {formatCount(values.rows.length)} London {plural}, so the table lists one
		borough at a time.
	</p>
	<div class="table-wrap" role="region" aria-labelledby="{uid}-caption">
		<table>
			<caption id="{uid}-caption">
				{values.label} for the {formatCount(listed.length)}
				{plural} in {boroughName}, in alphabetical order.
			</caption>
			<thead>
				<tr>
					<th scope="col">Area</th>
					<th scope="col" class="num">Value <span class="unit">({measureLabel(measure)})</span></th>
					{#if fractions}
						<th scope="col" class="num">Number</th>
						<th scope="col" class="num">
							Out of <span class="unit">({measure.denominator_noun})</span>
						</th>
					{/if}
				</tr>
			</thead>
			<tbody>
				{#each listed as row (row.code)}
					<tr class:active={row.code === selectedCode}>
						<th scope="row">
							<button
								type="button"
								class="area-link"
								aria-pressed={row.code === selectedCode}
								onclick={() => onSelect({ code: row.code, name: row.name, level: values.level })}
							>
								{row.name}
							</button>
							<span class="code">{row.code}</span>
						</th>
						<td
							class="num"
							class:nodata={row.value === null}
							title={row.value === null ? noDataReason(row.status, row.note) : undefined}
						>
							{formatValue(row.value, measure.unit)}
						</td>
						{#if fractions}
							<td class="num" class:nodata={row.numerator === null}>
								{formatCount(row.numerator)}
							</td>
							<td class="num" class:nodata={row.denominator === null}>
								{formatCount(row.denominator)}
							</td>
						{/if}
					</tr>
				{:else}
					<tr>
						<td colspan={fractions ? 4 : 2} class="nodata">No {plural} found for {boroughName}.</td>
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
</div>

<style>
	.detail-table {
		display: grid;
		gap: 0.35rem;
	}
	.detail-table select {
		font-size: 0.85rem;
		padding: 0.35rem 0.55rem;
	}
	.hint {
		margin: 0;
		font-size: 0.72rem;
		color: var(--mute);
	}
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
		min-width: 8rem;
	}
	.num {
		text-align: right;
		white-space: nowrap;
	}
	.nodata {
		font-style: italic;
		color: var(--mute);
	}
	.unit,
	.code {
		font-weight: 400;
		color: var(--mute);
	}
	.code {
		display: block;
		font-size: 0.68rem;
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
