<script lang="ts">
	/**
	 * Place mode "Needs vs provision": a choropleth of one indicator (borough, or LSOA for
	 * neighbourhood detail) beside listed services for an activity. Illustrative data for now.
	 * URL params: p.indicator, p.detail=lsoa, p.activity.
	 */
	import { untrack } from 'svelte';
	import { LONDON_BOROUGHS } from '#lib/place/boroughs.js';
	import { place } from '#lib/place/state.svelte.js';
	import type { SelectedArea } from '#lib/place/types.js';
	import IllustrativeBadge from '#lib/place/ui/IllustrativeBadge.svelte';
	import ProvenanceNote from '#lib/place/ui/ProvenanceNote.svelte';
	import AreaCard from './AreaCard.svelte';
	import BoroughTable from './BoroughTable.svelte';
	import ClassLegend from './ClassLegend.svelte';
	import IndicatorPicker from './IndicatorPicker.svelte';
	import LsoaTable from './LsoaTable.svelte';
	import ProvisionBars from './ProvisionBars.svelte';
	import { buildClasses } from './classing.js';
	import {
		DEFAULT_INDICATOR_ID,
		PROVISION_METHOD,
		getIndicatorValues,
		getProvisionCounts,
		listIndicators,
		listProvisionActivities,
		type Indicator,
		type IndicatorValues,
		type ProvisionActivity,
		type ProvisionCounts
	} from './data.js';
	import { EVIDENCE_LABEL, LEVEL_PLURAL, aggregateRate, measureLabel } from './format.js';
	import { NEEDS_OWNER, buildChoroplethLayer, nearestBoroughCode } from './layers.js';

	const uid = $props.id();
	const boroughs = [...LONDON_BOROUGHS].sort((a, b) => a.name.localeCompare(b.name, 'en-GB'));

	let indicators = $state.raw<Indicator[]>([]);
	let activities = $state.raw<ProvisionActivity[]>([]);
	let boroughValues = $state.raw<IndicatorValues | null>(null);
	let lsoaValues = $state.raw<IndicatorValues | null>(null);
	let lsoaStatus = $state<'idle' | 'loading' | 'ready' | 'error'>('idle');
	let lsoaAttempt = $state(0);
	let provision = $state.raw<ProvisionCounts | null>(null);
	let loadError = $state<string | null>(null);
	let showTable = $state(false);
	let tableBorough = $state<string | null>(null);

	const indicator = $derived(
		indicators.find((i) => i.id === place.params.indicator) ??
			indicators.find((i) => i.id === DEFAULT_INDICATOR_ID) ??
			indicators[0] ??
			null
	);
	const lsoaAvailable = $derived(indicator?.native_resolution === 'lsoa');
	const wantsDetail = $derived(place.params.detail === 'lsoa' && lsoaAvailable);
	const boroughData = $derived(boroughValues?.indicator.id === indicator?.id ? boroughValues : null);
	const lsoaData = $derived(lsoaValues?.indicator.id === indicator?.id ? lsoaValues : null);
	/** What the map shows: LSOAs once loaded, otherwise boroughs. */
	const shown = $derived(wantsDetail && lsoaData ? lsoaData : boroughData);
	const classes = $derived(shown ? buildClasses(shown.rows) : null);
	const layer = $derived(indicator && shown && classes ? buildChoroplethLayer(indicator, shown, classes) : null);
	const london = $derived(boroughData ? aggregateRate(boroughData.rows) : null);

	const activity = $derived(
		activities.find((a) => a.id === place.params.activity) ??
			activities.find((a) => a.id === indicator?.suggested_activity) ??
			activities[0] ??
			null
	);
	const provisionData = $derived(provision?.activity.id === activity?.id ? provision : null);

	const selected = $derived(place.selectedArea);
	const lsoaByCode = $derived(lsoaData ? new Map(lsoaData.rows.map((r) => [r.code, r])) : null);
	const selectedRow = $derived.by(() => {
		if (!selected) return null;
		if (selected.level === 'lsoa') return lsoaByCode?.get(selected.code) ?? null;
		if (selected.level === 'borough') return boroughData?.rows.find((r) => r.code === selected.code) ?? null;
		return null;
	});
	/** LSOA → borough, from any loaded LSOA set (the mapping is the same for every indicator). */
	const lsoaParent = $derived(lsoaValues ? new Map(lsoaValues.rows.map((r) => [r.code, r.parent_code])) : null);
	const selectedBoroughCode = $derived(
		selected?.level === 'borough'
			? selected.code
			: selected?.level === 'lsoa'
				? (lsoaParent?.get(selected.code) ?? null)
				: null
	);
	const noRowReason = $derived(
		selected?.level === 'lsoa' && indicator && !lsoaAvailable
			? `This indicator is published for ${LEVEL_PLURAL[indicator.native_resolution]}, not LSOAs.`
			: selected?.level === 'lsoa'
				? 'Turn on Neighbourhood detail to see values for this LSOA.'
				: 'This indicator has no values for this area.'
	);
	const selectedBoroughRow = $derived(
		selectedBoroughCode ? (boroughData?.rows.find((r) => r.code === selectedBoroughCode) ?? null) : null
	);
	const selectedProvision = $derived(
		selectedBoroughCode ? (provisionData?.rows.find((r) => r.code === selectedBoroughCode) ?? null) : null
	);

	const origin = $derived(place.context.origin);
	const tableBoroughCode = $derived(
		tableBorough ??
			selectedBoroughCode ??
			(origin ? nearestBoroughCode(origin.lat, origin.lng) : null) ??
			boroughs[0].code
	);

	// Registry lists (async, like the future API).
	$effect(() => {
		let live = true;
		Promise.all([listIndicators(), listProvisionActivities()])
			.then(([i, a]) => {
				if (!live) return;
				indicators = i;
				activities = a;
			})
			.catch(() => {
				if (live) loadError = 'Could not load the indicator list.';
			});
		return () => {
			live = false;
		};
	});

	// Borough values for the chosen indicator.
	$effect(() => {
		const id = indicator?.id;
		if (!id) return;
		let live = true;
		getIndicatorValues(id, 'borough')
			.then((v) => {
				if (live) boroughValues = v;
			})
			.catch(() => {
				if (live) loadError = 'Could not load values for this indicator.';
			});
		return () => {
			live = false;
		};
	});

	// LSOA values, only when neighbourhood detail is on.
	$effect(() => {
		const id = indicator?.id;
		void lsoaAttempt;
		if (!id || !wantsDetail) return;
		let live = true;
		lsoaStatus = 'loading';
		getIndicatorValues(id, 'lsoa')
			.then((v) => {
				if (!live) return;
				lsoaValues = v;
				lsoaStatus = 'ready';
			})
			.catch(() => {
				if (live) lsoaStatus = 'error';
			});
		return () => {
			live = false;
		};
	});

	// Provision counts for the chosen activity.
	$effect(() => {
		const id = activity?.id;
		if (!id) return;
		let live = true;
		getProvisionCounts(id).then((p) => {
			if (live) provision = p;
		});
		return () => {
			live = false;
		};
	});

	// Publish the map layer; clear it when the mode closes.
	$effect(() => {
		const next = layer;
		untrack(() => {
			if (next) place.setLayers(NEEDS_OWNER, [next]);
			else place.clearLayers(NEEDS_OWNER);
		});
	});
	$effect(() => () => untrack(() => place.clearLayers(NEEDS_OWNER)));

	function chooseIndicator(id: string) {
		place.setParam('indicator', id);
	}
	function setDetail(on: boolean) {
		place.setParam('detail', on ? 'lsoa' : null);
	}
	function chooseActivity(id: string) {
		place.setParam('activity', id);
	}
	function selectArea(area: SelectedArea) {
		place.selectedArea = area;
	}
</script>

<section class="needs" aria-labelledby="{uid}-title">
	<header class="head">
		<div>
			<p class="kicker">Needs vs provision</p>
			<h3 id="{uid}-title">{indicator?.label ?? 'Choose an indicator'}</h3>
		</div>
		<IllustrativeBadge />
	</header>
	<p class="intro">
		Shade London by one indicator, then set it beside the services listed for an activity. Where a high value meets
		few listed services, the area is worth investigating further. These are prompts for questions, not conclusions.
	</p>

	{#if loadError}<p class="error" role="alert">{loadError}</p>{/if}

	<IndicatorPicker {indicators} selectedId={indicator?.id ?? null} onSelect={chooseIndicator} />

	{#if indicator}
		<dl class="meta">
			<div><dt>Measure</dt><dd>{measureLabel(indicator)}</dd></div>
			<div><dt>Published for</dt><dd>{LEVEL_PLURAL[indicator.native_resolution]}</dd></div>
			<div><dt>Evidence</dt><dd>{EVIDENCE_LABEL[indicator.evidence_type]}</dd></div>
			<div class="wide"><dt>Planned source</dt><dd>{indicator.source_name} ({indicator.period})</dd></div>
		</dl>

		<fieldset class="level">
			<legend>Area level</legend>
			<div class="segmented">
				<label class:on={!wantsDetail}>
					<input
						type="radio"
						name="{uid}-level"
						checked={!wantsDetail}
						onchange={() => setDetail(false)}
					/>
					Boroughs
				</label>
				<label class:on={wantsDetail} class:off={!lsoaAvailable}>
					<input
						type="radio"
						name="{uid}-level"
						checked={wantsDetail}
						disabled={!lsoaAvailable}
						aria-describedby="{uid}-level-hint"
						onchange={() => setDetail(true)}
					/>
					Neighbourhood detail
				</label>
			</div>
		</fieldset>
		<p id="{uid}-level-hint" class="hint" role="status">
			{#if !lsoaAvailable}
				Neighbourhood detail (LSOA) needs an indicator published for LSOAs. This one is published for
				{LEVEL_PLURAL[indicator.native_resolution]}, so the map shows boroughs.
			{:else if wantsDetail && lsoaStatus === 'loading' && !lsoaData}
				Loading neighbourhood areas (about 5,000 LSOAs)…
			{:else if wantsDetail && lsoaStatus === 'error'}
				Could not load neighbourhood areas. The map shows boroughs.
			{:else if wantsDetail}
				Showing LSOAs, neighbourhoods of about 1,500 people.
			{:else}
				Showing boroughs. Neighbourhood detail shows LSOAs.
			{/if}
		</p>
		{#if wantsDetail && lsoaStatus === 'error'}
			<button type="button" class="secondary small" onclick={() => lsoaAttempt++}>Try again</button>
		{/if}

		{#if classes && shown}
			<ClassLegend {classes} unit={indicator.unit} measure={measureLabel(indicator)} level={shown.level} />
		{/if}

		<div class="view-toggle">
			<button
				type="button"
				class="secondary small"
				aria-expanded={showTable}
				aria-controls="{uid}-table"
				onclick={() => (showTable = !showTable)}
			>
				{showTable ? 'Hide table' : 'Show as table'}
			</button>
			<span class="hint">Same values as the map</span>
		</div>
		<div id="{uid}-table" hidden={!showTable}>
			{#if showTable}
				{#if shown?.level === 'lsoa'}
					<LsoaTable
						{indicator}
						rows={shown.rows}
						{boroughs}
						boroughCode={tableBoroughCode}
						selectedCode={selected?.code ?? null}
						onBoroughChange={(code) => (tableBorough = code)}
						onSelect={selectArea}
					/>
				{:else if boroughData}
					<BoroughTable
						{indicator}
						rows={boroughData.rows}
						provisionRows={provisionData?.rows ?? null}
						activityLabel={activity?.label ?? 'the chosen activity'}
						selectedCode={selected?.code ?? null}
						onSelect={selectArea}
					/>
				{/if}
			{/if}
		</div>

		{#if selected}
			<AreaCard
				area={selected}
				{indicator}
				row={selectedRow}
				{noRowReason}
				boroughRow={selectedBoroughRow}
				{london}
				provisionRow={selectedProvision}
				activityLabel={activity?.label ?? 'the chosen activity'}
				onClear={() => (place.selectedArea = null)}
			/>
		{:else}
			<p class="hint">Select an area on the map or in the table to see its numbers.</p>
		{/if}

		{#if layer}
			<ProvenanceNote provenance={layer.provenance} />
		{/if}

		<section class="provision" aria-labelledby="{uid}-provision">
			<div class="sub-head">
				<h4 id="{uid}-provision">Provision by borough</h4>
				<IllustrativeBadge compact />
			</div>
			<label class="field" for="{uid}-activity">
				Activity
				<select
					id="{uid}-activity"
					value={activity?.id ?? ''}
					onchange={(e) => chooseActivity(e.currentTarget.value)}
				>
					{#each activities as a (a.id)}
						<option value={a.id}>{a.label}</option>
					{/each}
				</select>
			</label>
			<p class="method">
				<strong>Method:</strong>
				{PROVISION_METHOD}. Counts are per borough and not adjusted for population. Registered addresses are not
				counted, because a registered address is not a service location.
			</p>
			{#if boroughData && provisionData && activity}
				<ProvisionBars
					{indicator}
					needRows={boroughData.rows}
					provisionRows={provisionData.rows}
					activityLabel={activity.label}
					selectedCode={selectedBoroughCode}
					onSelect={selectArea}
				/>
			{:else}
				<p class="hint" role="status">Loading provision counts…</p>
			{/if}
			{#if provisionData}
				<ProvenanceNote provenance={provisionData.provenance} />
			{/if}
		</section>
	{/if}
</section>

<style>
	.needs {
		display: grid;
		gap: 0.7rem;
		min-width: 0;
	}
	.head {
		display: flex;
		justify-content: space-between;
		align-items: flex-start;
		gap: 0.6rem;
	}
	.kicker {
		margin: 0;
		font-size: 0.66rem;
		font-weight: 700;
		letter-spacing: 0.05em;
		text-transform: uppercase;
		color: var(--accent-ink);
	}
	h3 {
		font-size: 1.2rem;
		margin-top: 0.15rem;
	}
	h4 {
		margin: 0;
		font-family: 'Newsreader', Georgia, serif;
		font-size: 1.02rem;
		font-weight: 600;
		letter-spacing: -0.01em;
	}
	.intro {
		margin: 0;
		font-size: 0.82rem;
		color: var(--ink-soft);
		line-height: 1.45;
	}
	.hint {
		margin: 0;
		font-size: 0.74rem;
		color: var(--mute);
	}
	.error {
		margin: 0;
		font-size: 0.82rem;
	}
	.meta {
		margin: 0;
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 0.4rem 0.6rem;
		padding: 0.5rem 0.6rem;
		border: 1px solid var(--line);
		border-radius: var(--radius);
		background: var(--surface);
	}
	.meta div {
		min-width: 0;
	}
	.meta .wide {
		grid-column: 1 / -1;
	}
	.meta dt {
		font-size: 0.64rem;
		font-weight: 700;
		letter-spacing: 0.04em;
		text-transform: uppercase;
		color: var(--mute);
	}
	.meta dd {
		margin: 0;
		font-size: 0.78rem;
		color: var(--ink);
		overflow-wrap: anywhere;
	}
	.level {
		border: 0;
		margin: 0;
		padding: 0;
		min-width: 0;
	}
	.level legend {
		padding: 0;
		margin-bottom: 0.3rem;
		font-size: 0.7rem;
		font-weight: 700;
		letter-spacing: 0.04em;
		text-transform: uppercase;
		color: var(--mute);
	}
	.segmented {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 0.25rem;
		padding: 0.2rem;
		border: 1px solid var(--line-strong);
		border-radius: var(--radius);
		background: var(--surface-strong);
	}
	.segmented label {
		position: relative;
		display: flex;
		justify-content: center;
		align-items: center;
		padding: 0.35rem 0.5rem;
		border-radius: 0.35rem;
		font-size: 0.8rem;
		font-weight: 600;
		color: var(--ink-soft);
		cursor: pointer;
		text-align: center;
		transition: background 140ms var(--ease), color 140ms var(--ease);
	}
	.segmented label.on {
		background: var(--ink);
		color: #fff;
	}
	.segmented label.off {
		cursor: not-allowed;
		opacity: 0.55;
	}
	.segmented input {
		position: absolute;
		opacity: 0;
		width: 1px;
		height: 1px;
	}
	.segmented label:has(input:focus-visible) {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
	.view-toggle {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		flex-wrap: wrap;
	}
	.small {
		font-size: 0.78rem;
		padding: 0.35rem 0.65rem;
	}
	.provision {
		display: grid;
		gap: 0.5rem;
		padding-top: 0.7rem;
		border-top: 1px solid var(--line);
	}
	.sub-head {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 0.5rem;
	}
	.provision select {
		font-size: 0.85rem;
		padding: 0.4rem 0.55rem;
	}
	.method {
		margin: 0;
		font-size: 0.74rem;
		color: var(--ink-soft);
		line-height: 1.4;
		padding: 0.45rem 0.55rem;
		border-left: 3px solid var(--line-strong);
		background: var(--surface);
		border-radius: 0 0.35rem 0.35rem 0;
	}
	@media (max-width: 420px) {
		.meta {
			grid-template-columns: 1fr 1fr;
		}
	}
</style>
