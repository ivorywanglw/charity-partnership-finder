<script lang="ts">
	/** Table alternative to the map and scatter plot: the same raw values for every borough. */
	import { bivariateLabel, thirdLabel, type Classified } from './bivariate.js';
	import type { ExpansionData, ExpansionRow } from './data.js';
	import {
		NO_DATA,
		formatInt,
		formatNeedValue,
		formatPer10k,
		isRate,
		needStatusNote,
		provisionSourceLabel
	} from './format.js';

	let {
		rows,
		data,
		selectedCode,
		onselect
	}: {
		rows: Classified<ExpansionRow>[];
		data: ExpansionData;
		selectedCode: string | null;
		onselect: (row: ExpansionRow) => void;
	} = $props();

	type SortKey = 'name' | 'need' | 'provision';
	let sortKey = $state<SortKey>('name');
	let ascending = $state(true);

	const rate = $derived(isRate(data.indicator));
	/** Boroughs with few residents, where a handful of charities gives a high rate per 10,000. */
	const smallPopulations = $derived(
		rows.filter((r) => r.provision.residents !== null && r.provision.residents < 20000)
	);

	const valueOf = (r: ExpansionRow, key: SortKey) =>
		key === 'name' ? r.name : key === 'need' ? r.need.value : r.provision.per10k;

	const sorted = $derived(
		[...rows].sort((a, b) => {
			const va = valueOf(a, sortKey);
			const vb = valueOf(b, sortKey);
			// No data always sorts last, whatever the direction.
			if (va === null && vb === null) return a.name.localeCompare(b.name, 'en-GB');
			if (va === null) return 1;
			if (vb === null) return -1;
			const cmp = typeof va === 'string' ? va.localeCompare(String(vb), 'en-GB') : va - (vb as number);
			return ascending ? cmp : -cmp;
		})
	);

	function sortBy(key: SortKey) {
		if (sortKey === key) ascending = !ascending;
		else {
			sortKey = key;
			ascending = true;
		}
	}

	const ariaSort = (key: SortKey) => (sortKey === key ? (ascending ? 'ascending' : 'descending') : 'none');

	function downloadCsv() {
		const { indicator, activity } = data;
		const header = [
			'Borough code',
			'Borough',
			`Need: ${indicator.label} (${indicator.unit})`,
			`Need numerator (${indicator.numeratorLabel ?? 'not published'})`,
			`Need denominator (${indicator.denominatorLabel ?? 'not published'})`,
			'Need data status',
			`Provision: local charities tagged ${activity.label} (UK-CAT ${activity.code}) per 10,000 residents`,
			'Provision count (local charities in the category)',
			'Residents (Census 2021 usual residents)',
			'Local charities listing the borough (any category)',
			'Provision counted from',
			'Need third',
			'Provision third',
			'Bivariate cell',
			'Need source',
			'Provision sources'
		];
		const blank = (v: number | null) => (v === null ? '' : String(v));
		const needSource = data.needProvenance.title;
		const provisionSources = [...data.provisionProvenance, data.populationProvenance].map((p) => p.title).join('; ');
		const lines = sorted.map((r) => [
			r.code,
			r.name,
			blank(r.need.value),
			blank(r.need.numerator),
			blank(r.need.denominator),
			r.need.status,
			blank(r.provision.per10k),
			blank(r.provision.count),
			blank(r.provision.residents),
			blank(r.provision.localTotal),
			provisionSourceLabel(r.provision.nationalExcluded),
			thirdLabel(r.cell?.need ?? null),
			thirdLabel(r.cell?.provision ?? null),
			bivariateLabel(r.cell),
			needSource,
			provisionSources
		]);
		const csv = [header, ...lines]
			.map((cols) => cols.map((c) => `"${String(c).replaceAll('"', '""')}"`).join(','))
			.join('\n');
		const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
		const a = document.createElement('a');
		a.href = url;
		a.download = `expansion-${indicator.id}-ukcat-${activity.code}.csv`;
		a.click();
		setTimeout(() => URL.revokeObjectURL(url), 1000);
	}
</script>

<p class="table-note">
	{data.indicator.label} against local charities tagged {data.activity.label}, by borough.
	"No data" means the value is missing; it is not zero.
</p>
<div class="table-wrap">
	<table>
		<caption class="visually-hidden">
			{data.indicator.label} against local charities tagged {data.activity.label} per 10,000 residents, by borough
		</caption>
		<thead>
			<tr>
				<th scope="col" aria-sort={ariaSort('name')}>
					<button type="button" class="sort" onclick={() => sortBy('name')}>Borough</button>
				</th>
				<th scope="col" aria-sort={ariaSort('need')}>
					<button type="button" class="sort" onclick={() => sortBy('need')}>Need</button>
				</th>
				<th scope="col" aria-sort={ariaSort('provision')}>
					<button type="button" class="sort" onclick={() => sortBy('provision')}>Provision per 10,000</button>
				</th>
				<th scope="col">Cell</th>
			</tr>
		</thead>
		<tbody>
			{#each sorted as row (row.code)}
				{@const status = needStatusNote(row)}
				<tr class:selected={row.code === selectedCode}>
					<th scope="row">
						<button
							type="button"
							class="link"
							aria-pressed={row.code === selectedCode}
							onclick={() => onselect(row)}>{row.name}</button
						>
					</th>
					<td>
						{#if row.need.value === null}
							<span class="nodata">{NO_DATA}</span>
							{#if status}<small>{status}</small>{/if}
						{:else}
							{formatNeedValue(row.need.value, data.indicator)}
							{#if rate}
								<small>
									{#if row.need.numerator === null || row.need.denominator === null}
										numerator and denominator not published
									{:else}
										{formatInt(row.need.numerator)} of {formatInt(row.need.denominator)}
									{/if}
								</small>
							{/if}
						{/if}
					</td>
					<td>
						{#if row.provision.per10k === null}
							<span class="nodata">{NO_DATA}</span>
						{:else}
							{formatPer10k(row.provision.per10k)}
							<small>{formatInt(row.provision.count)} charities of {formatInt(row.provision.residents)} residents</small>
						{/if}
					</td>
					<td class="cell">{bivariateLabel(row.cell)}</td>
				</tr>
			{/each}
		</tbody>
	</table>
</div>
<div class="table-foot">
	<p>
		Provision counts charities whose self-declared area of operation lists the borough and that are tagged
		{data.activity.label} (UK-CAT {data.activity.code}); national and London-wide charities are excluded.
		Residents are Census 2021 usual residents.
		{#if smallPopulations.length}
			{smallPopulations.map((r) => `${r.name} has ${formatInt(r.provision.residents)} residents`).join('; ')}, so a
			few charities give a high rate per 10,000.
		{/if}
	</p>
	<button type="button" class="secondary" onclick={downloadCsv}>Download CSV</button>
</div>

<style>
	.table-wrap {
		overflow-x: auto;
		border: 1px solid var(--line);
		border-radius: var(--radius);
		background: var(--surface-strong);
	}

	table {
		width: 100%;
		border-collapse: collapse;
		font-size: 0.8rem;
	}

	.table-note {
		margin: 0 0 0.4rem;
		font-size: 0.76rem;
		color: var(--mute);
	}

	.visually-hidden {
		position: absolute;
		width: 1px;
		height: 1px;
		padding: 0;
		margin: -1px;
		overflow: hidden;
		clip: rect(0 0 0 0);
		white-space: nowrap;
		border: 0;
	}

	th,
	td {
		text-align: left;
		vertical-align: top;
		padding: 0.35rem 0.55rem;
		border-top: 1px solid var(--line);
	}

	thead th {
		border-top: 0;
	}

	thead th {
		font-size: 0.7rem;
		font-weight: 700;
		letter-spacing: 0.03em;
		color: var(--mute);
		white-space: nowrap;
	}

	td {
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}

	td.cell {
		white-space: normal;
		min-width: 8rem;
	}

	tbody th {
		min-width: 7rem;
	}

	td small {
		display: block;
		color: var(--mute);
		font-size: 0.72rem;
	}

	tr.selected {
		background: var(--focus-soft);
	}

	.nodata {
		color: var(--mute);
		font-style: italic;
	}

	.cell {
		color: var(--ink-soft);
	}

	button.sort,
	button.link {
		padding: 0;
		border: 0;
		background: transparent;
		font: inherit;
		text-align: left;
	}

	button.sort {
		color: var(--mute);
		font-weight: 700;
	}

	button.sort::after {
		content: ' ↕';
		opacity: 0.5;
	}

	th[aria-sort='ascending'] button.sort::after {
		content: ' ↑';
		opacity: 1;
	}

	th[aria-sort='descending'] button.sort::after {
		content: ' ↓';
		opacity: 1;
	}

	button.link {
		color: var(--accent-ink);
		font-weight: 600;
		text-decoration: underline;
		text-underline-offset: 0.15em;
	}

	button.sort:hover:not(:disabled),
	button.link:hover:not(:disabled) {
		background: transparent;
		color: var(--accent);
	}

	.table-foot {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		align-items: center;
		gap: 0.5rem;
		margin-top: 0.45rem;
	}

	.table-foot p {
		margin: 0;
		font-size: 0.74rem;
		color: var(--mute);
	}

	.table-foot button {
		font-size: 0.78rem;
		padding: 0.35rem 0.65rem;
	}
</style>
