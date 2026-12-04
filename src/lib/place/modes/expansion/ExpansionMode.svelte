<script lang="ts">
	/**
	 * Expansion candidates: pick a need indicator (real borough figures) and a UK-CAT category, see need
	 * against local charity provision per 10,000 residents as a bivariate map, a scatter plot or a
	 * table, and the boroughs in the higher-need, lower-provision cell. No score, no ranking.
	 */
	import type { FeatureCollection } from 'geojson';
	import { onDestroy, onMount, untrack } from 'svelte';
	import { publishedLayers } from '#lib/place/registry.js';
	import { place } from '#lib/place/state.svelte.js';
	import ProvenanceNote from '#lib/place/ui/ProvenanceNote.svelte';
	import BivariateLegend from './BivariateLegend.svelte';
	import CandidateList from './CandidateList.svelte';
	import ExpansionTable from './ExpansionTable.svelte';
	import ScatterPlot from './ScatterPlot.svelte';
	import { bivariateLabel, candidateRows, classifyBivariate } from './bivariate.js';
	import { loadBoundaries } from './boundaries.js';
	import {
		DEFAULT_ACTIVITY_ID,
		DEFAULT_INDICATOR_ID,
		boroughBasisText,
		getExpansionData,
		groupByTheme,
		listActivities,
		listNeedIndicators,
		uniqueProvenance,
		type Activity,
		type ExpansionData,
		type ExpansionRow,
		type NeedIndicator
	} from './data.js';
	import {
		formatInt,
		needCountsLabel,
		needStatusNote,
		needText,
		provisionShareText,
		provisionSourceLabel,
		provisionText
	} from './format.js';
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
	let showAllIndicators = $state(false);

	const choose = <T extends { id: string }>(items: T[], wanted: string | undefined, fallback: string) =>
		(items.find((i) => i.id === wanted) ?? items.find((i) => i.id === fallback) ?? items[0])?.id ?? null;

	const indicatorId = $derived(choose(indicators, place.params[P_INDICATOR], DEFAULT_INDICATOR_ID));
	const activityId = $derived(choose(activities, place.params[P_ACTIVITY], DEFAULT_ACTIVITY_ID));
	const indicator = $derived(indicators.find((i) => i.id === indicatorId) ?? null);
	const activity = $derived(activities.find((a) => a.id === activityId) ?? null);

	/** The registry's short list by default; the chosen indicator always stays in the list. */
	const indicatorGroups = $derived(
		groupByTheme(indicators.filter((i) => showAllIndicators || i.featured || i.id === indicatorId))
	);

	const classified = $derived(
		data
			? classifyBivariate(
					data.rows,
					(r) => r.need.value,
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
				failed = 'Could not load the list of need indicators and UK-CAT categories.';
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
				failed = 'Could not load need and provision for this indicator and category.';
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
	</header>
	<p class="lede">
		Compare a need with local charity provision in each London borough. Boroughs where need is in the higher third
		and provision in the lower third are listed as worth investigating further. There is no score and no ranking.
	</p>

	<div class="controls">
		<div class="field-stack">
			<label class="field">
				Need indicator (borough figures)
				<select
					value={indicatorId ?? ''}
					disabled={!indicators.length}
					onchange={(e) => place.setParam(P_INDICATOR, e.currentTarget.value)}
				>
					{#each indicatorGroups as group (group.theme)}
						<optgroup label={group.label}>
							{#each group.indicators as i (i.id)}
								<option value={i.id}>{i.label}</option>
							{/each}
						</optgroup>
					{/each}
				</select>
			</label>
			<label class="check">
				<input type="checkbox" bind:checked={showAllIndicators} disabled={!indicators.length} />
				Show all {indicators.length || ''} indicators
			</label>
		</div>
		<label class="field">
			Activity area (UK-CAT category)
			<select
				value={activityId ?? ''}
				disabled={!activities.length}
				onchange={(e) => place.setParam(P_ACTIVITY, e.currentTarget.value)}
			>
				{#each activities as a (a.id)}
					<option value={a.id}>{a.label} ({a.code})</option>
				{/each}
			</select>
		</label>
	</div>
	{#if indicator}
		<p class="mapping">
			Need: {indicator.label}, {boroughBasisText(indicator)}; {indicator.period}.
			{#if indicator.higherIsWorse === null}
				<span class="muted-inline">This is context rather than a measure of need in itself.</span>
			{/if}
		</p>
	{/if}
	{#if activity}
		<p class="mapping">
			Counts as relevant provision: charities tagged
			<span class="tag">{activity.code} {activity.label}</span>
			whose declared area of operation lists the borough, per 10,000 residents.
			<span class="muted-inline"
				>UK-CAT tags are modelled from charity names and activities ({formatInt(activity.charities)} London
				charities carry this one). Declared areas are self-reported.</span
			>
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
					indicator={data.indicator}
					provisionLabel="Local charities tagged {data.activity.label}"
				/>
				<ScatterPlot
					rows={classified.rows}
					indicator={data.indicator}
					activity={data.activity}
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
			{@const status = needStatusNote(selectedRow)}
			{@const counts = needCountsLabel(data.indicator)}
			{@const share = provisionShareText(selectedRow, data.activity)}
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
					<dd>
						{data.indicator.label}: {needText(selectedRow, data.indicator)}{status ? ` (${status})` : ''}
						{#if counts}<small>{counts}</small>{/if}
					</dd>
					<dt>Provision</dt>
					<dd>
						Local charities tagged {data.activity.label}: {provisionText(selectedRow)}
						{#if share}<small>{share}</small>{/if}
					</dd>
					<dt>Counted from</dt>
					<dd>{provisionSourceLabel(selectedRow.provision.nationalExcluded)}</dd>
				</dl>
			</section>
		{/if}

		<CandidateList {candidates} {data} {selectedCode} onselect={select} />

		<footer class="sources">
			<ProvenanceNote
				provenance={boundary ? uniqueProvenance([...data.provenance, boundary.provenance]) : data.provenance}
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

	.field-stack {
		display: grid;
		gap: 0.25rem;
		min-width: 0;
	}

	.field-stack select {
		max-width: 100%;
	}

	.check {
		display: flex;
		align-items: center;
		gap: 0.35rem;
		font-size: 0.74rem;
		color: var(--mute);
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

	dd small {
		display: block;
		color: var(--mute);
		font-size: 0.74rem;
	}

	.sources {
		padding-top: 0.2rem;
	}
</style>
