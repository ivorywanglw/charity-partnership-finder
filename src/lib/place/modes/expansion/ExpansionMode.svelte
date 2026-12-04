<script lang="ts">
	/**
	 * Expansion candidates: pick a need indicator and an activity area, see need against relevant
	 * provision per borough as a bivariate map, a scatter plot or a table, and the boroughs in the
	 * higher-need, lower-provision cell. ILLUSTRATIVE data until the place-data API lands.
	 */
	import type { FeatureCollection } from 'geojson';
	import { onDestroy, onMount, untrack } from 'svelte';
	import { publishedLayers } from '#lib/place/registry.js';
	import { place } from '#lib/place/state.svelte.js';
	import IllustrativeBadge from '#lib/place/ui/IllustrativeBadge.svelte';
	import ProvenanceNote from '#lib/place/ui/ProvenanceNote.svelte';
	import BivariateLegend from './BivariateLegend.svelte';
	import CandidateList from './CandidateList.svelte';
	import ExpansionTable from './ExpansionTable.svelte';
	import ScatterPlot from './ScatterPlot.svelte';
	import { bivariateLabel, candidateRows, classifyBivariate } from './bivariate.js';
	import { loadBoundaries } from './boundaries.js';
	import {
		getExpansionData,
		listActivities,
		listNeedIndicators,
		type Activity,
		type ExpansionData,
		type ExpansionRow,
		type NeedIndicator
	} from './data.js';
	import { needText, provisionSourceLabel, provisionText } from './format.js';
	import { OWNER, bivariateLayer, selectedLayer } from './layers.js';

	const P_INDICATOR = 'expansion.indicator';
	const P_ACTIVITY = 'expansion.activity';

	const boundary = publishedLayers.find((l) => l.id === 'london-boroughs-2021') ?? null;

	let indicators = $state<NeedIndicator[]>([]);
	let activities = $state<Activity[]>([]);
	let data = $state<ExpansionData | null>(null);
	let loading = $state(true);
	let failed = $state<string | null>(null);
	let boundaries = $state<FeatureCollection | null>(null);
	let view = $state<'chart' | 'table'>('chart');

	const indicatorId = $derived(
		indicators.find((i) => i.id === place.params[P_INDICATOR])?.id ?? indicators[0]?.id ?? null
	);
	const activityId = $derived(
		activities.find((a) => a.id === place.params[P_ACTIVITY])?.id ?? activities[0]?.id ?? null
	);
	const activity = $derived(activities.find((a) => a.id === activityId) ?? null);

	const classified = $derived(
		data
			? classifyBivariate(
					data.rows,
					(r) => r.need.rate,
					(r) => r.provision.per10k
				)
			: null
	);
	const candidates = $derived(classified ? candidateRows(classified.rows) : []);
	const selectedCode = $derived(place.selectedArea?.level === 'borough' ? place.selectedArea.code : null);
	const selectedRow = $derived(classified?.rows.find((r) => r.code === selectedCode) ?? null);

	onMount(() => {
		Promise.all([listNeedIndicators(), listActivities()])
			.then(([i, a]) => {
				indicators = i;
				activities = a;
			})
			.catch(() => {
				failed = 'Could not load the list of indicators and activities.';
				loading = false;
			});
		if (boundary) {
			loadBoundaries(boundary.url)
				.then((fc) => (boundaries = fc))
				.catch(() => {
					// The outline is optional; the selected-borough card still shows the values.
				});
		}
	});

	$effect(() => {
		const i = indicatorId;
		const a = activityId;
		if (!i || !a) return;
		let stale = false;
		loading = true;
		failed = null;
		getExpansionData(i, a)
			.then((d) => {
				if (stale) return;
				data = d;
				loading = false;
			})
			.catch(() => {
				if (stale) return;
				failed = 'Could not load need and provision for this combination.';
				loading = false;
			});
		return () => {
			stale = true;
		};
	});

	$effect(() => {
		if (!boundary || !data || !classified) return;
		const layers = [bivariateLayer(boundary, data, classified.rows)];
		const outline = selectedLayer(boundary, boundaries, selectedCode);
		if (outline) layers.push(outline);
		untrack(() => place.setLayers(OWNER, layers));
	});

	onDestroy(() => place.clearLayers(OWNER));

	function select(row: ExpansionRow) {
		place.selectedArea = { code: row.code, name: row.name, level: 'borough' };
	}
</script>

<div class="expansion">
	<header class="head">
		<div class="title">
			<p class="kicker">Place</p>
			<h2>Expansion candidates</h2>
		</div>
		<IllustrativeBadge />
	</header>
	<p class="lede">
		Compare a need with relevant provision in each London borough. Boroughs where need is in the higher third and
		provision in the lower third are listed as worth investigating further. There is no score and no ranking.
	</p>

	<div class="controls">
		<label class="field">
			Need indicator
			<select
				value={indicatorId ?? ''}
				disabled={!indicators.length}
				onchange={(e) => place.setParam(P_INDICATOR, e.currentTarget.value)}
			>
				{#each indicators as i (i.id)}
					<option value={i.id}>{i.label}</option>
				{/each}
			</select>
		</label>
		<label class="field">
			Activity area
			<select
				value={activityId ?? ''}
				disabled={!activities.length}
				onchange={(e) => place.setParam(P_ACTIVITY, e.currentTarget.value)}
			>
				{#each activities as a (a.id)}
					<option value={a.id}>{a.label}</option>
				{/each}
			</select>
		</label>
	</div>
	{#if activity}
		<p class="mapping">
			Counts as relevant provision:
			{#each activity.tags as tag (tag)}<span class="tag">{tag}</span>{' '}{/each}
			<span class="muted-inline">(illustrative activity tags)</span>
		</p>
	{/if}

	{#if failed}
		<p class="error" role="alert">{failed}</p>
	{:else if !data || !classified}
		<p class="status" aria-live="polite">Loading need and provision…</p>
	{:else}
		<div class="card" aria-busy={loading}>
			<div class="card-head">
				<h3>Need against provision</h3>
				<div class="view-toggle" role="group" aria-label="Show as">
					<button
						type="button"
						class:on={view === 'chart'}
						aria-pressed={view === 'chart'}
						onclick={() => (view = 'chart')}>Chart</button
					>
					<button
						type="button"
						class:on={view === 'table'}
						aria-pressed={view === 'table'}
						onclick={() => (view = 'table')}>Table</button
					>
				</div>
			</div>

			{#if view === 'chart'}
				<BivariateLegend
					needBreaks={classified.needBreaks}
					provisionBreaks={classified.provisionBreaks}
					needLabel={data.indicator.label}
				/>
				<ScatterPlot
					rows={classified.rows}
					indicator={data.indicator}
					needBreaks={classified.needBreaks}
					provisionBreaks={classified.provisionBreaks}
					{selectedCode}
					onselect={select}
				/>
				<p class="hint">The map uses the same colours. Select a dot or a borough on the map to see its values.</p>
			{:else}
				<ExpansionTable rows={classified.rows} {data} {selectedCode} onselect={select} />
			{/if}
		</div>

		{#if selectedRow}
			<section class="card selected" aria-live="polite" aria-labelledby="expansion-selected-title">
				<div class="card-head">
					<h3 id="expansion-selected-title">{selectedRow.name}</h3>
					<button type="button" class="ghost small" onclick={() => (place.selectedArea = null)}
						>Clear selection</button
					>
				</div>
				<p class="cell-label">{bivariateLabel(selectedRow.cell)}</p>
				<dl>
					<dt>Need</dt>
					<dd>{data.indicator.label}: {needText(selectedRow, data.indicator)}</dd>
					<dt>Provision</dt>
					<dd>{data.activity.label}: {provisionText(selectedRow)}</dd>
					<dt>Counted from</dt>
					<dd>{provisionSourceLabel(selectedRow.provision.source, selectedRow.provision.nationalExcluded)}</dd>
				</dl>
			</section>
		{/if}

		<CandidateList {candidates} {data} {selectedCode} onselect={select} />

		<footer class="sources">
			<ProvenanceNote
				provenance={boundary
					? [data.needProvenance, data.provisionProvenance, boundary.provenance]
					: [data.needProvenance, data.provisionProvenance]}
			/>
		</footer>
	{/if}
</div>

<style>
	.expansion {
		display: grid;
		gap: 0.8rem;
	}

	.head {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 0.6rem;
		flex-wrap: wrap;
	}

	.kicker {
		margin: 0;
		font-size: 0.68rem;
		font-weight: 700;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--accent-ink);
	}

	h2 {
		font-size: 1.25rem;
	}

	h3 {
		font-size: 1rem;
	}

	.lede {
		margin: 0;
		font-size: 0.86rem;
		color: var(--ink-soft);
	}

	.controls {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(11rem, 1fr));
		gap: 0.6rem;
	}

	.mapping {
		margin: -0.2rem 0 0;
		font-size: 0.76rem;
		color: var(--ink-soft);
		line-height: 1.8;
	}

	.muted-inline {
		color: var(--mute);
	}

	.status {
		margin: 0;
		color: var(--mute);
		font-size: 0.86rem;
	}

	.card {
		display: grid;
		gap: 0.7rem;
		padding: 0.85rem;
		border: 1px solid var(--line);
		border-radius: var(--radius-lg);
		background: var(--surface);
	}

	.card[aria-busy='true'] {
		opacity: 0.7;
	}

	.card.selected {
		border-color: #fed7aa;
		background: var(--focus-soft);
		gap: 0.35rem;
	}

	.card-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		flex-wrap: wrap;
	}

	.view-toggle {
		display: inline-grid;
		grid-template-columns: 1fr 1fr;
		gap: 0.2rem;
		padding: 0.2rem;
		border-radius: 999px;
		background: rgba(255, 255, 255, 0.7);
		border: 1px solid var(--line);
	}

	.view-toggle button {
		border: 0;
		background: transparent;
		border-radius: 999px;
		padding: 0.25rem 0.7rem;
		font-size: 0.75rem;
		font-weight: 700;
		color: var(--mute);
	}

	.view-toggle button:hover:not(:disabled) {
		background: rgba(15, 118, 110, 0.08);
		color: var(--ink);
	}

	.view-toggle button.on,
	.view-toggle button.on:hover:not(:disabled) {
		background: var(--accent);
		color: #fff;
	}

	.hint {
		margin: 0;
		font-size: 0.76rem;
		color: var(--mute);
	}

	.cell-label {
		margin: 0;
		font-size: 0.8rem;
		font-weight: 600;
		color: var(--ink-soft);
	}

	button.small {
		font-size: 0.76rem;
		padding: 0.25rem 0.5rem;
	}

	dl {
		display: grid;
		grid-template-columns: auto 1fr;
		gap: 0.1rem 0.6rem;
		margin: 0;
		font-size: 0.82rem;
	}

	dt {
		color: var(--mute);
		font-weight: 600;
	}

	dd {
		margin: 0;
		font-variant-numeric: tabular-nums;
	}

	.sources {
		padding-top: 0.2rem;
	}
</style>
