<script lang="ts">
	/**
	 * The Place panel beside the matched-peers list: tools, mode tabs (lazy-loaded), the selected
	 * area, and the layer list with show/hide, legends, sources and a table view per layer.
	 * Works with empty registries while other pieces are still landing.
	 */
	import { untrack } from 'svelte';
	import { modes, tools } from '../registry.js';
	import { place } from '../state.svelte.js';
	import type { AreaLevel, LegendItem, PlaceLayer } from '../types.js';
	import IllustrativeBadge from '../ui/IllustrativeBadge.svelte';
	import ProvenanceNote from '../ui/ProvenanceNote.svelte';
	import LayerTable from './LayerTable.svelte';
	import LazyComponent from './LazyComponent.svelte';

	const LEVEL_LABEL: Record<AreaLevel, string> = {
		borough: 'Borough',
		ward: 'Ward',
		msoa: 'MSOA',
		lsoa: 'LSOA'
	};

	const activeMode = $derived(modes.find((m) => m.id === place.mode) ?? modes[0] ?? null);
	const layers = $derived(place.layers);
	const anyIllustrative = $derived(place.visibleLayers.some((l) => l.illustrative));
	let tablesOpen = $state<string[]>([]);

	// A mode publishes layers under its own id; drop layers of modes that are no longer active.
	$effect(() => {
		const active = activeMode?.id ?? null;
		untrack(() => {
			for (const m of modes) if (m.id !== active) place.clearLayers(m.id);
		});
	});

	function selectMode(id: string) {
		place.mode = id;
	}

	function onTabKey(e: KeyboardEvent, index: number) {
		if (!modes.length) return;
		let next = -1;
		if (e.key === 'ArrowRight') next = (index + 1) % modes.length;
		else if (e.key === 'ArrowLeft') next = (index - 1 + modes.length) % modes.length;
		else if (e.key === 'Home') next = 0;
		else if (e.key === 'End') next = modes.length - 1;
		if (next < 0) return;
		e.preventDefault();
		selectMode(modes[next].id);
		document.getElementById(`place-tab-${modes[next].id}`)?.focus();
	}

	function toggleTable(id: string) {
		tablesOpen = tablesOpen.includes(id) ? tablesOpen.filter((t) => t !== id) : [...tablesOpen, id];
	}

	function legendFor(layer: PlaceLayer): LegendItem[] {
		if (layer.legend?.length) return layer.legend;
		if (layer.kind === 'polygon') {
			return [{ label: layer.title, swatch: 'outline', color: layer.style.color ?? '#0f766e' }];
		}
		return [];
	}

	function kindLabel(layer: PlaceLayer) {
		if (layer.kind === 'polygon') return 'Areas';
		if (layer.kind === 'points') return `${layer.points.length.toLocaleString('en-GB')} points`;
		return `${layer.lines.length.toLocaleString('en-GB')} connections`;
	}
</script>

<section class="place-panel" aria-labelledby="place-panel-title" data-testid="place-panel">
	<header class="pp-head">
		<div class="pp-title">
			<h2 id="place-panel-title">Place</h2>
			<p class="muted">Area context for this search: boundaries, needs and local provision.</p>
		</div>
		{#if anyIllustrative}<IllustrativeBadge />{/if}
	</header>

	{#if tools.length}
		<div class="pp-tools" role="group" aria-label="Place tools">
			{#each tools as tool (tool.id)}
				<div class="pp-tool">
					<LazyComponent load={tool.load} label={tool.label} />
				</div>
			{/each}
		</div>
	{/if}

	{#if modes.length && activeMode}
		<div class="pp-tabs" role="tablist" aria-label="Place modes">
			{#each modes as m, i (m.id)}
				<button
					type="button"
					role="tab"
					id="place-tab-{m.id}"
					class="pp-tab"
					class:on={activeMode.id === m.id}
					aria-selected={activeMode.id === m.id}
					aria-controls="place-tabpanel"
					tabindex={activeMode.id === m.id ? 0 : -1}
					title={m.description}
					onclick={() => selectMode(m.id)}
					onkeydown={(e) => onTabKey(e, i)}>{m.label}</button
				>
			{/each}
		</div>
		<div class="pp-mode" role="tabpanel" id="place-tabpanel" aria-labelledby="place-tab-{activeMode.id}">
			<p class="muted pp-mode-desc">{activeMode.description}</p>
			{#key activeMode.id}
				<LazyComponent load={activeMode.load} label={activeMode.label} />
			{/key}
		</div>
	{:else}
		<p class="pp-empty muted">
			Place views are on their way. Borough boundaries are on the map now: select a borough to see
			its name and code.
		</p>
	{/if}

	{#if place.selectedArea}
		<article class="pp-area" aria-labelledby="place-area-title">
			<div>
				<p class="pp-kicker">Selected area</p>
				<strong id="place-area-title" class="pp-area-name">{place.selectedArea.name}</strong>
				<p class="muted pp-area-meta">
					{LEVEL_LABEL[place.selectedArea.level] ?? place.selectedArea.level} · {place.selectedArea.code}
				</p>
			</div>
			<button type="button" class="ghost pp-clear" onclick={() => (place.selectedArea = null)}>Clear</button>
		</article>
	{/if}

	<section class="pp-layers" aria-labelledby="place-layers-title">
		<h3 id="place-layers-title">Map layers</h3>
		{#if !layers.length}
			<p class="muted pp-empty">No Place layers yet.</p>
		{:else}
			<ul class="pp-layer-list">
				{#each layers as layer (layer.id)}
					{@const visible = !place.hidden.includes(layer.id)}
					{@const tableOpen = tablesOpen.includes(layer.id)}
					<li class="pp-layer" class:off={!visible}>
						<div class="pp-layer-row">
							<label class="pp-layer-toggle">
								<input
									type="checkbox"
									checked={visible}
									onchange={() => place.toggleLayer(layer.id)}
								/>
								<span class="pp-layer-title">{layer.title}</span>
							</label>
							<span class="pp-layer-kind">{kindLabel(layer)}</span>
							{#if layer.illustrative}<IllustrativeBadge compact />{/if}
						</div>
						{#if legendFor(layer).length}
							<ul class="pp-legend" aria-label="Legend for {layer.title}">
								{#each legendFor(layer) as item}
									<li>
										<i
											class="sw sw-{item.swatch}"
											style="--sw: {item.color}"
											aria-hidden="true"
										></i>
										{item.label}
									</li>
								{/each}
							</ul>
						{/if}
						<div class="pp-layer-foot">
							<ProvenanceNote provenance={layer.provenance} />
							<button
								type="button"
								class="ghost pp-table-btn"
								aria-expanded={tableOpen}
								aria-controls="place-table-{layer.id}"
								onclick={() => toggleTable(layer.id)}>{tableOpen ? 'Hide table' : 'Show as table'}</button
							>
						</div>
						{#if tableOpen}
							<div id="place-table-{layer.id}">
								<LayerTable {layer} />
							</div>
						{/if}
					</li>
				{/each}
			</ul>
		{/if}
	</section>
</section>

<style>
	.place-panel {
		display: grid;
		gap: 0.75rem;
		align-content: start;
		min-width: 0;
	}

	.pp-head {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-start;
		justify-content: space-between;
		gap: 0.5rem 0.75rem;
	}

	.pp-title h2 {
		font-size: 1.1rem;
	}

	.pp-title .muted {
		margin: 0.2rem 0 0;
		font-size: 0.8rem;
	}

	.pp-tools {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
	}

	.pp-tabs {
		display: flex;
		flex-wrap: wrap;
		gap: 0.15rem;
		padding: 0.15rem;
		background: rgba(15, 118, 110, 0.08);
		border: 1px solid var(--line);
		border-radius: var(--radius);
	}

	.pp-tab {
		flex: 1 1 auto;
		background: transparent;
		color: var(--ink-soft);
		border: 1px solid transparent;
		font-weight: 600;
		font-size: 0.8rem;
		padding: 0.4rem 0.6rem;
	}

	.pp-tab:hover:not(:disabled) {
		background: rgba(15, 118, 110, 0.08);
		color: var(--ink);
	}

	.pp-tab.on {
		background: var(--surface-strong);
		color: var(--accent-ink);
		border-color: #99f6e4;
		box-shadow: 0 1px 2px rgba(15, 118, 110, 0.08);
	}

	.pp-mode {
		display: grid;
		gap: 0.5rem;
		min-width: 0;
	}

	.pp-mode-desc {
		margin: 0;
		font-size: 0.8rem;
	}

	.pp-empty {
		margin: 0;
		font-size: 0.82rem;
	}

	.pp-area {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 0.5rem;
		padding: 0.65rem 0.75rem;
		border: 1px solid #a5f3fc;
		border-radius: var(--radius);
		background: linear-gradient(165deg, #ffffff 0%, #ecfeff 100%);
	}

	.pp-kicker {
		margin: 0;
		font-size: 0.68rem;
		font-weight: 700;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--accent-ink);
	}

	.pp-area-name {
		display: block;
		font-family: 'Newsreader', Georgia, serif;
		font-size: 1.02rem;
		margin: 0.1rem 0 0.15rem;
	}

	.pp-area-meta {
		margin: 0;
		font-size: 0.78rem;
	}

	.pp-clear {
		font-size: 0.78rem;
		padding: 0.3rem 0.55rem;
	}

	.pp-layers h3 {
		font-size: 0.95rem;
		margin-bottom: 0.4rem;
	}

	.pp-layer-list {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: 0.45rem;
	}

	.pp-layer {
		padding: 0.55rem 0.65rem;
		border: 1px solid var(--line);
		border-radius: var(--radius);
		background: var(--surface-strong);
		display: grid;
		gap: 0.35rem;
	}

	.pp-layer.off {
		background: var(--surface);
	}

	.pp-layer.off .pp-legend {
		opacity: 0.55;
	}

	.pp-layer-row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.35rem 0.5rem;
	}

	.pp-layer-toggle {
		display: inline-flex;
		align-items: center;
		gap: 0.45rem;
		font-size: 0.85rem;
		font-weight: 600;
		cursor: pointer;
		flex: 1 1 12rem;
		min-width: 0;
	}

	.pp-layer-kind {
		font-size: 0.72rem;
		color: var(--mute);
	}

	.pp-legend {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-wrap: wrap;
		gap: 0.25rem 0.75rem;
		font-size: 0.75rem;
		color: var(--ink-soft);
	}

	.pp-legend li {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
	}

	.sw {
		display: inline-block;
		flex: 0 0 auto;
		width: 0.85rem;
		height: 0.6rem;
		border-radius: 2px;
	}

	.sw-outline {
		border: 2px solid var(--sw);
		background: transparent;
	}

	.sw-fill {
		background: var(--sw);
		box-shadow: inset 0 0 0 1px rgba(15, 47, 44, 0.12);
	}

	.sw-point {
		width: 0.6rem;
		border-radius: 999px;
		background: var(--sw);
		box-shadow: 0 0 0 1.5px #fff, 0 0 0 2.5px rgba(15, 47, 44, 0.15);
	}

	.sw-line {
		height: 0;
		border-top: 3px solid var(--sw);
		border-radius: 0;
	}

	.pp-layer-foot {
		display: flex;
		flex-wrap: wrap;
		align-items: flex-start;
		justify-content: space-between;
		gap: 0.25rem 0.5rem;
	}

	.pp-table-btn {
		font-size: 0.75rem;
		padding: 0.2rem 0.45rem;
		color: var(--accent-ink);
	}
</style>
