<script lang="ts">
	/**
	 * Explain this area: a short plain-English summary of published figures for the selected
	 * area (or its borough summary), its borough and London. Template-based; every number shown
	 * comes from `getAreaFigures`, which reads the real indicator exports.
	 */
	import { place } from '#lib/place/state.svelte.js';
	import ProvenanceNote from '#lib/place/ui/ProvenanceNote.svelte';
	import { getAreaFigures, type AreaFigures, type Count, type Gap, type RateUnit } from './data.js';
	import { formatNumber, formatRate, GAP_SHORT, narrate } from './narrate.js';

	const hintId = $props.id();
	let open = $state(false);
	let asTable = $state(false);
	let loading = $state(false);
	let failed = $state(false);
	let figures = $state<AreaFigures | null>(null);

	const area = $derived(place.selectedArea);
	const story = $derived(figures ? narrate(figures) : null);

	$effect(() => {
		const current = area;
		if (!open || !current) {
			figures = null;
			return;
		}
		let cancelled = false;
		figures = null;
		loading = true;
		failed = false;
		getAreaFigures(current)
			.then((f) => {
				if (!cancelled) figures = f;
			})
			.catch(() => {
				if (!cancelled) failed = true;
			})
			.finally(() => {
				if (!cancelled) loading = false;
			});
		return () => {
			cancelled = true;
		};
	});

	const subBorough = $derived(figures?.level != null && figures.level !== 'borough');
	const areaHeading = $derived(
		figures?.level === 'borough' ? (figures.borough?.name ?? '') : (figures?.requested.name ?? '')
	);

	const cell = (c: Count | null, unit: RateUnit) =>
		c === null || c.rate === null
			? null
			: {
					rate: formatRate(c.rate, unit),
					parts:
						c.numerator === null || c.denominator === null
							? 'Counts not published'
							: `${formatNumber(c.numerator)} of ${formatNumber(c.denominator)}`
				};
	const gapLabel = (gap: Gap | null) => (gap ? GAP_SHORT[gap] : null);
</script>

<div class="explain">
	{#if !area}
		<button type="button" class="secondary" disabled aria-describedby={hintId}>Explain this area</button>
		<p class="hint" id={hintId}>Select an area on the map to explain it.</p>
	{:else if !open}
		<button type="button" class="secondary" onclick={() => (open = true)}>Explain {area.name}</button>
		<p class="hint">A short summary of published figures for this area, its borough and London, with their sources.</p>
	{:else}
		<div class="head">
			<div class="view" role="group" aria-label="Show explanation as">
				<button type="button" class="toggle" aria-pressed={!asTable} onclick={() => (asTable = false)}>Summary</button>
				<button type="button" class="toggle" aria-pressed={asTable} onclick={() => (asTable = true)}>Table</button>
			</div>
			<button type="button" class="ghost" onclick={() => (open = false)}>Hide</button>
		</div>

		<div aria-live="polite" aria-busy={loading}>
			{#if failed}
				<p class="error">Figures could not be loaded. Try again in a moment.</p>
			{:else if loading && !story}
				<p class="hint">Loading figures…</p>
			{:else if story && figures}
				<p class="intro">{story.intro}</p>

				{#if story.sentences.length && !asTable}
					<ul class="sentences">
						{#each story.sentences as s (s.indicatorId)}
							<li>
								<p>{s.text}</p>
								<p class="period">Period: {s.period}</p>
								<ProvenanceNote provenance={s.provenance} />
							</li>
						{/each}
					</ul>
				{:else if story.sentences.length && figures.borough}
					<div class="table-wrap">
						<table>
							<caption>
								Figures for {areaHeading}{subBorough ? `, ${figures.borough.name}` : ''} and London
							</caption>
							<thead>
								<tr>
									<th scope="col">Indicator</th>
									<th scope="col">{areaHeading}</th>
									{#if subBorough}<th scope="col">{figures.borough.name}</th>{/if}
									<th scope="col">London</th>
									<th scope="col">Source</th>
								</tr>
							</thead>
							<tbody>
								{#each figures.figures as f (f.indicatorId)}
									{@const a = cell(f.area, f.unit)}
									{@const b = cell(f.borough, f.unit)}
									{@const l = cell(f.london, f.unit)}
									<tr>
										<th scope="row">
											{f.label}<span class="base">of {f.base} · {f.period}</span>
										</th>
										<td>
											{#if a}
												{a.rate}<span class="parts">{a.parts}</span>
											{:else}
												<span class="nodata">No data</span>
												{#if gapLabel(f.areaGap)}<span class="parts">{gapLabel(f.areaGap)}</span>{/if}
											{/if}
										</td>
										{#if subBorough}
											<td>
												{#if b}{b.rate}<span class="parts">{b.parts}</span>{:else}<span class="nodata">No data</span>{/if}
											</td>
										{/if}
										<td>
											{#if l}{l.rate}<span class="parts">{l.parts}</span>{:else}<span class="nodata">No data</span>{/if}
										</td>
										<td><ProvenanceNote provenance={f.provenance} /></td>
									</tr>
								{/each}
							</tbody>
						</table>
					</div>
				{/if}

				<details class="limits">
					<summary>Before relying on this</summary>
					<ul>
						{#each story.limitations as item}<li>{item}</li>{/each}
					</ul>
				</details>
			{/if}
		</div>
	{/if}
</div>

<style>
	.explain {
		display: grid;
		gap: 0.5rem;
		font-size: 0.85rem;
	}
	.explain > button {
		justify-self: start;
	}
	.explain > button:disabled {
		cursor: not-allowed;
	}
	.hint,
	.intro {
		margin: 0;
		font-size: 0.78rem;
		color: var(--mute);
	}
	.intro {
		color: var(--ink-soft);
		font-size: 0.85rem;
	}
	.head {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 0.5rem;
	}
	.view {
		display: inline-flex;
		border: 1px solid var(--line-strong);
		border-radius: var(--radius);
		overflow: hidden;
	}
	.toggle {
		padding: 0.3rem 0.65rem;
		border: none;
		border-radius: 0;
		background: var(--surface-strong);
		color: var(--ink-soft);
		font-size: 0.78rem;
	}
	.toggle:hover:not(:disabled) {
		background: var(--accent-soft);
		color: var(--accent-ink);
	}
	.toggle[aria-pressed='true'] {
		background: var(--accent);
		color: #fff;
	}
	.sentences .period {
		font-size: 0.72rem;
		color: var(--mute);
	}
	.sentences {
		list-style: none;
		margin: 0.5rem 0 0;
		padding: 0;
		display: grid;
		gap: 0.6rem;
	}
	.sentences li {
		padding-left: 0.65rem;
		border-left: 2px solid var(--line-strong);
	}
	.sentences p {
		margin: 0 0 0.2rem;
		color: var(--ink);
	}
	.table-wrap {
		margin-top: 0.5rem;
		overflow-x: auto;
	}
	table {
		width: 100%;
		border-collapse: collapse;
		font-size: 0.78rem;
	}
	caption {
		text-align: left;
		font-weight: 600;
		color: var(--ink-soft);
		padding-bottom: 0.3rem;
	}
	th,
	td {
		text-align: left;
		vertical-align: top;
		padding: 0.35rem 0.4rem;
		border-bottom: 1px solid var(--line);
	}
	thead th {
		font-size: 0.7rem;
		text-transform: uppercase;
		letter-spacing: 0.04em;
		color: var(--mute);
	}
	tbody th {
		font-weight: 600;
	}
	.base,
	.parts {
		display: block;
		font-weight: 400;
		color: var(--mute);
		font-size: 0.72rem;
	}
	.nodata {
		font-style: italic;
		color: var(--mute);
	}
	.limits {
		margin-top: 0.6rem;
		font-size: 0.78rem;
		color: var(--ink-soft);
	}
	.limits summary {
		cursor: pointer;
		font-weight: 600;
	}
	.limits ul {
		margin: 0.3rem 0 0;
		padding-left: 1.1rem;
	}
</style>
