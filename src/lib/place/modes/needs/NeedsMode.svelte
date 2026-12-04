<script lang="ts">
	/**
	 * Place mode "Needs vs provision": a choropleth of one real indicator at its native resolution
	 * (LSOA, MSOA, ward or borough) or its borough summary, beside local charities for a UK-CAT
	 * category per borough (plus Open Sessions sessions where relevant).
	 * URL params: p.indicator, p.detail=<native level> (finer areas), p.activity (UK-CAT code).
	 */
	import { untrack } from 'svelte';
	import { LONDON_BOROUGHS } from '#lib/place/boroughs.js';
	import { place } from '#lib/place/state.svelte.js';
	import type { SelectedArea } from '#lib/place/types.js';
	import ProvenanceNote from '#lib/place/ui/ProvenanceNote.svelte';
	import AreaCard from './AreaCard.svelte';
	import BoroughTable from './BoroughTable.svelte';
	import ClassLegend from './ClassLegend.svelte';
	import DetailTable from './DetailTable.svelte';
	import IndicatorPicker from './IndicatorPicker.svelte';
	import ProvisionBars from './ProvisionBars.svelte';
	import { buildClasses } from './classing.js';
	import {
		DEFAULT_INDICATOR_ID,
		PROVISION_METHOD,
		getAreaParent,
		getIndicatorValues,
		getProvisionCounts,
		listIndicators,
		listProvisionActivities,
		listThemes,
		suggestionReason,
		type Indicator,
		type IndicatorTheme,
		type IndicatorValues,
		type ProvisionActivity,
		type ProvisionCounts
	} from './data.js';
	import {
		EVIDENCE_LABEL,
		LEVEL_COUNT,
		LEVEL_DETAIL,
		LEVEL_HINT,
		LEVEL_PLURAL,
		aggregateRate,
		measureLabel
	} from './format.js';
	import {
		NEEDS_OWNER,
		buildChoroplethLayer,
		indicatorPalette,
		nearestBoroughCode
	} from './layers.js';

	const uid = $props.id();
	const boroughs = [...LONDON_BOROUGHS].sort((a, b) => a.name.localeCompare(b.name, 'en-GB'));

	let indicators = $state.raw<Indicator[]>([]);
	let themes = $state.raw<IndicatorTheme[]>([]);
	let activities = $state.raw<ProvisionActivity[]>([]);
	let boroughValues = $state.raw<IndicatorValues | null>(null);
	let detailValues = $state.raw<IndicatorValues | null>(null);
	let detailStatus = $state<'idle' | 'loading' | 'ready' | 'error'>('idle');
	let detailAttempt = $state(0);
	let provision = $state.raw<ProvisionCounts | null>(null);
	let provisionError = $state<string | null>(null);
	let loadError = $state<string | null>(null);
	let showTable = $state(false);
	let tableBorough = $state<string | null>(null);
	/** Parent borough of the selected ward, MSOA or LSOA, looked up when the loaded rows lack it. */
	let lookedUpParent = $state.raw<{ code: string; parent: string | null } | null>(null);

	const indicator = $derived(
		indicators.find((i) => i.id === place.params.indicator) ??
			indicators.find((i) => i.id === DEFAULT_INDICATOR_ID) ??
			indicators[0] ??
			null
	);
	const native = $derived(indicator?.native_resolution ?? 'borough');
	const hasBorough = $derived(indicator?.levels.includes('borough') ?? false);
	const detailAvailable = $derived(!!indicator && native !== 'borough');
	/** Finer areas: on request, or always when the indicator has no borough figures. */
	const wantsDetail = $derived(detailAvailable && (!hasBorough || !!place.params.detail));
	const boroughData = $derived(
		hasBorough && boroughValues?.indicator.id === indicator?.id ? boroughValues : null
	);
	const detailData = $derived(
		detailValues?.indicator.id === indicator?.id && detailValues?.level === native
			? detailValues
			: null
	);
	/** What the map shows: finer areas once loaded, otherwise boroughs. */
	const shown = $derived(wantsDetail && detailData ? detailData : boroughData);
	const classes = $derived(
		shown && indicator ? buildClasses(shown.rows, 5, indicatorPalette(indicator)) : null
	);
	const layer = $derived(
		indicator && shown && classes ? buildChoroplethLayer(indicator, shown, classes) : null
	);
	const london = $derived(
		boroughData && indicator ? aggregateRate(boroughData.rows, indicator.multiplier) : null
	);

	const activity = $derived(
		activities.find((a) => a.id === place.params.activity) ??
			activities.find((a) => a.id === indicator?.suggested_activity) ??
			activities[0] ??
			null
	);
	const suggested = $derived(
		activities.find((a) => a.id === indicator?.suggested_activity) ?? null
	);
	const provisionData = $derived(provision?.activity.id === activity?.id ? provision : null);

	const selected = $derived(place.selectedArea);
	const detailByCode = $derived(
		detailData ? new Map(detailData.rows.map((r) => [r.code, r])) : null
	);
	const selectedRow = $derived.by(() => {
		if (!selected) return null;
		if (selected.level === 'borough')
			return boroughData?.rows.find((r) => r.code === selected.code) ?? null;
		if (selected.level === native) return detailByCode?.get(selected.code) ?? null;
		return null;
	});
	/** The values the selected area's own figure comes from. */
	const selectedValues = $derived(selected?.level === 'borough' ? boroughData : detailData);
	const selectedBoroughCode = $derived.by(() => {
		if (!selected) return null;
		if (selected.level === 'borough') return selected.code;
		if (selectedRow?.parent_code) return selectedRow.parent_code;
		return lookedUpParent?.code === selected.code ? lookedUpParent.parent : null;
	});
	const noRowReason = $derived.by(() => {
		if (!selected || !indicator) return '';
		if (selected.level === 'borough' && !hasBorough)
			return `This indicator has no borough figures. It is published for ${LEVEL_PLURAL[native]} only.`;
		if (selected.level !== 'borough' && selected.level !== native)
			return `This indicator is published for ${LEVEL_PLURAL[native]}${hasBorough && native !== 'borough' ? ' and boroughs' : ''}, not ${LEVEL_PLURAL[selected.level]}.`;
		if (selected.level === native && !wantsDetail)
			return `Turn on ${LEVEL_DETAIL[native]} to see the value for this area.`;
		if (selected.level === native && !detailData) return 'Loading…';
		return 'This indicator has no value for this area.';
	});
	const selectedBoroughRow = $derived(
		selectedBoroughCode
			? (boroughData?.rows.find((r) => r.code === selectedBoroughCode) ?? null)
			: null
	);
	const selectedProvision = $derived(
		selectedBoroughCode
			? (provisionData?.rows.find((r) => r.code === selectedBoroughCode) ?? null)
			: null
	);

	const origin = $derived(place.context.origin);
	const tableBoroughCode = $derived(
		tableBorough ??
			selectedBoroughCode ??
			(origin ? nearestBoroughCode(origin.lat, origin.lng) : null) ??
			boroughs[0].code
	);

	// Indicator registry, themes and UK-CAT categories.
	$effect(() => {
		let live = true;
		Promise.all([listIndicators(), listThemes(), listProvisionActivities()])
			.then(([i, t, a]) => {
				if (!live) return;
				indicators = i;
				themes = t;
				activities = a;
			})
			.catch(() => {
				if (live) loadError = 'Could not load the indicator list.';
			});
		return () => {
			live = false;
		};
	});

	// Borough figures for the chosen indicator, when it has them.
	$effect(() => {
		const id = indicator?.id;
		if (!id || !hasBorough) return;
		let live = true;
		loadError = null;
		getIndicatorValues(id, 'borough')
			.then((v) => {
				if (live) boroughValues = v;
			})
			.catch(() => {
				if (live) loadError = 'Could not load borough figures for this indicator.';
			});
		return () => {
			live = false;
		};
	});

	// Values at the native level (ward, MSOA or LSOA), only when finer areas are shown.
	$effect(() => {
		const id = indicator?.id;
		const level = native;
		void detailAttempt;
		if (!id || !wantsDetail) return;
		let live = true;
		detailStatus = 'loading';
		getIndicatorValues(id, level)
			.then((v) => {
				if (!live) return;
				detailValues = v;
				detailStatus = 'ready';
			})
			.catch(() => {
				if (live) detailStatus = 'error';
			});
		return () => {
			live = false;
		};
	});

	// Provision counts for the chosen category.
	$effect(() => {
		const id = activity?.id;
		if (!id) return;
		let live = true;
		provisionError = null;
		getProvisionCounts(id)
			.then((p) => {
				if (live) provision = p;
			})
			.catch(() => {
				if (live) provisionError = 'Could not load provision counts.';
			});
		return () => {
			live = false;
		};
	});

	// Parent borough of a selected ward, MSOA or LSOA whose row is not loaded.
	$effect(() => {
		const area = selected;
		if (!area || area.level === 'borough' || selectedRow?.parent_code) return;
		if (untrack(() => lookedUpParent?.code === area.code)) return;
		let live = true;
		getAreaParent(area.code, area.level)
			.then((parent) => {
				if (live) lookedUpParent = { code: area.code, parent };
			})
			.catch(() => {
				if (live) lookedUpParent = { code: area.code, parent: null };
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
		place.setParam('detail', on ? native : null);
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
		<p class="kicker">Needs vs provision</p>
		<h3 id="{uid}-title">{indicator?.label ?? 'Choose an indicator'}</h3>
	</header>
	<p class="intro">
		Shade London by one indicator, then set it beside the charities that declare they work in each
		borough. Where a high value meets few local charities, the area is worth investigating further.
		These are prompts for questions, not conclusions.
	</p>

	{#if loadError}<p class="error" role="alert">{loadError}</p>{/if}

	<IndicatorPicker
		{indicators}
		{themes}
		selectedId={indicator?.id ?? null}
		onSelect={chooseIndicator}
	/>

	{#if indicator}
		<dl class="meta">
			<div>
				<dt>Measure</dt>
				<dd>{measureLabel(indicator)}</dd>
			</div>
			<div>
				<dt>Published for</dt>
				<dd>
					{LEVEL_PLURAL[native]}{hasBorough && native !== 'borough'
						? indicator.borough_basis === 'derived'
							? ', borough summary recomputed'
							: ', borough summary published'
						: ''}
				</dd>
			</div>
			<div>
				<dt>Evidence</dt>
				<dd title={indicator.evidence_detail ?? undefined}>
					{EVIDENCE_LABEL[indicator.evidence_type]}
				</dd>
			</div>
			{#if indicator.numerator_label && indicator.denominator_label}
				<div class="wide">
					<dt>Counts</dt>
					<dd>{indicator.numerator_label}, out of {indicator.denominator_label}</dd>
				</div>
			{/if}
			<div class="wide">
				<dt>Source</dt>
				<dd>{indicator.source_name} ({indicator.period})</dd>
			</div>
		</dl>
		{#if indicator.evidence_type === 'composite_index'}
			<p class="note">
				Composite index: it combines several measures into one score, so use it for context rather
				than as a direct measure of one need. The source link below has its methodology.
			</p>
		{/if}
		{#if indicator.description}
			<details class="caveats">
				<summary>Notes on this indicator</summary>
				<p>{indicator.description}</p>
			</details>
		{/if}

		<fieldset class="level">
			<legend>Area level</legend>
			<div class="segmented">
				<label class:on={!wantsDetail} class:off={!hasBorough}>
					<input
						type="radio"
						name="{uid}-level"
						checked={!wantsDetail}
						disabled={!hasBorough}
						aria-describedby="{uid}-level-hint"
						onchange={() => setDetail(false)}
					/>
					Boroughs
				</label>
				<label class:on={wantsDetail} class:off={!detailAvailable}>
					<input
						type="radio"
						name="{uid}-level"
						checked={wantsDetail}
						disabled={!detailAvailable}
						aria-describedby="{uid}-level-hint"
						onchange={() => setDetail(true)}
					/>
					{detailAvailable ? LEVEL_DETAIL[native] : 'Finer areas'}
				</label>
			</div>
		</fieldset>
		<p id="{uid}-level-hint" class="hint" role="status">
			{#if !detailAvailable}
				Published for boroughs only, so the map shows boroughs.
			{:else if wantsDetail && detailStatus === 'loading' && !detailData}
				Loading {LEVEL_COUNT[native]}…
			{:else if wantsDetail && detailStatus === 'error'}
				Could not load {LEVEL_PLURAL[native]}.{hasBorough ? ' The map shows boroughs.' : ''}
			{:else if !hasBorough}
				No borough figures are published for this indicator. {LEVEL_HINT[native]}
			{:else if wantsDetail}
				{LEVEL_HINT[native]}
			{:else}
				Showing boroughs. {LEVEL_DETAIL[native]} shows the figures at the level the source publishes.
			{/if}
		</p>
		{#if wantsDetail && detailStatus === 'error'}
			<button type="button" class="secondary small" onclick={() => detailAttempt++}>
				Try again
			</button>
		{/if}

		{#if classes && shown}
			<ClassLegend
				{classes}
				unit={shown.measure.unit}
				measure={shown.level === 'borough' && shown.label !== indicator.label
					? `${shown.label}: ${measureLabel(shown.measure)}`
					: measureLabel(shown.measure)}
				level={shown.level}
				lowerIsWorse={indicator.higher_is_worse === false}
			/>
			{#if shown.level === 'borough' && shown.method}
				<p class="hint">Borough figures: {shown.method}</p>
			{/if}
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
			{#if showTable && shown}
				{#if shown.level !== 'borough'}
					<DetailTable
						values={shown}
						{boroughs}
						boroughCode={tableBoroughCode}
						selectedCode={selected?.code ?? null}
						onBoroughChange={(code) => (tableBorough = code)}
						onSelect={selectArea}
					/>
				{:else}
					<BoroughTable
						values={shown}
						provision={provisionData}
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
				label={selectedValues?.label ?? indicator.label}
				measure={selectedValues?.measure ?? indicator}
				row={selectedRow}
				{noRowReason}
				boroughRow={selectedBoroughRow}
				boroughLabel={boroughData?.label ?? null}
				boroughMeasure={boroughData?.measure ?? null}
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
			<h4 id="{uid}-provision">Provision by borough</h4>
			<label class="field" for="{uid}-activity">
				Activity (UK-CAT category)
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
			{#if suggested}
				<p class="hint">
					Suggested for this indicator: {suggested.label}, because {suggestionReason(indicator)}.
					This link is hand-made, so choose another category if it fits your question better.
				</p>
			{/if}
			<p class="method">
				<strong>Method:</strong>
				{PROVISION_METHOD}. Counts are per borough and not adjusted for population.
				{#if provisionData?.sessions_method}
					<br /><strong>Open Sessions:</strong> {provisionData.sessions_method}
				{/if}
			</p>
			{#if provisionError}
				<p class="error" role="alert">{provisionError}</p>
			{:else if provisionData && activity && (boroughData || !hasBorough)}
				<ProvisionBars
					need={boroughData}
					provision={provisionData}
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
		display: grid;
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
		line-height: 1.4;
	}
	.note {
		margin: 0;
		font-size: 0.76rem;
		color: var(--ink-soft);
		line-height: 1.4;
	}
	.caveats {
		font-size: 0.74rem;
		color: var(--ink-soft);
	}
	.caveats summary {
		cursor: pointer;
	}
	.caveats p {
		margin: 0.3rem 0 0;
		line-height: 1.4;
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
		transition:
			background 140ms var(--ease),
			color 140ms var(--ease);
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
