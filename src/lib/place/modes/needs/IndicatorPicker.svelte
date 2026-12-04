<script lang="ts">
	/**
	 * Search and pick one indicator from the real registry, grouped by theme. The short list shows
	 * the registry's featured indicators; "Show all" or a search covers every indicator.
	 */
	import type { Indicator, IndicatorTheme } from './data.js';
	import { EVIDENCE_LABEL, LEVEL_PLURAL, measureLabel } from './format.js';

	let {
		indicators,
		themes,
		selectedId,
		onSelect
	}: {
		indicators: Indicator[];
		themes: IndicatorTheme[];
		selectedId: string | null;
		onSelect: (id: string) => void;
	} = $props();

	const uid = $props.id();
	let query = $state('');
	let showAll = $state(false);

	const featuredCount = $derived(indicators.filter((i) => i.featured).length);
	const groups = $derived.by(() => {
		const q = query.trim().toLowerCase();
		const visible = (i: Indicator) =>
			q
				? [i.label, i.theme_label, i.source_name, i.id].some((s) => s.toLowerCase().includes(q))
				: showAll || i.featured || i.id === selectedId;
		const known = new Set(themes.map((t) => t.id));
		const ordered = [
			...themes,
			...[...new Set(indicators.map((i) => i.theme))]
				.filter((id) => !known.has(id))
				.map((id) => ({ id, label: indicators.find((i) => i.theme === id)?.theme_label ?? id }))
		];
		return ordered
			.map((theme) => ({
				theme,
				items: indicators.filter((i) => i.theme === theme.id && visible(i))
			}))
			.filter((g) => g.items.length > 0);
	});
	const shown = $derived(groups.reduce((n, g) => n + g.items.length, 0));

	function levelsText(i: Indicator): string {
		const native = `by ${LEVEL_PLURAL[i.native_resolution]}`;
		return i.native_resolution !== 'borough' && i.levels.includes('borough')
			? `${native}, borough summary`
			: native;
	}
</script>

<div class="picker">
	<label class="field" for="{uid}-search">Indicator</label>
	<input
		id="{uid}-search"
		type="search"
		placeholder="Search, e.g. care, housing, Census, IMD"
		autocomplete="off"
		aria-controls="{uid}-list"
		aria-describedby="{uid}-count"
		bind:value={query}
	/>
	<div class="picker-bar">
		<label class="all">
			<input type="checkbox" bind:checked={showAll} disabled={query.trim() !== ''} />
			Show all {indicators.length} indicators
		</label>
		<span id="{uid}-count" class="count" aria-live="polite">
			{shown} of {indicators.length} shown{!showAll && !query.trim()
				? ` (${featuredCount} featured)`
				: ''}
		</span>
	</div>
	<div class="picker-list" id="{uid}-list">
		{#each groups as group (group.theme.id)}
			<fieldset>
				<legend>{group.theme.label}</legend>
				{#each group.items as item (item.id)}
					<label class="option" class:checked={item.id === selectedId}>
						<input
							type="radio"
							name="{uid}-indicator"
							value={item.id}
							checked={item.id === selectedId}
							onchange={() => onSelect(item.id)}
						/>
						<span class="option-text">
							<span class="option-label">{item.label}</span>
							<span class="option-meta">
								{measureLabel(item)} · {levelsText(item)}{item.evidence_type === 'composite_index'
									? ` · ${EVIDENCE_LABEL.composite_index}`
									: ''}
							</span>
						</span>
					</label>
				{/each}
			</fieldset>
		{:else}
			<p class="empty">No indicators match “{query.trim()}”.</p>
		{/each}
	</div>
</div>

<style>
	.picker {
		display: grid;
		gap: 0.35rem;
	}
	.picker input[type='search'] {
		font-size: 0.85rem;
		padding: 0.4rem 0.6rem;
	}
	.picker-bar {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		gap: 0.2rem 0.6rem;
		align-items: center;
	}
	.all {
		display: inline-flex;
		gap: 0.35rem;
		align-items: center;
		font-size: 0.76rem;
		color: var(--ink-soft);
		cursor: pointer;
	}
	.count {
		font-size: 0.72rem;
		color: var(--mute);
	}
	.picker-list {
		max-height: 15rem;
		overflow: auto;
		border: 1px solid var(--line);
		border-radius: var(--radius);
		background: var(--surface-strong);
		padding: 0.25rem 0.35rem 0.4rem;
	}
	fieldset {
		border: 0;
		margin: 0;
		padding: 0.3rem 0 0;
		min-width: 0;
	}
	legend {
		padding: 0 0.3rem;
		font-size: 0.66rem;
		font-weight: 700;
		letter-spacing: 0.05em;
		text-transform: uppercase;
		color: var(--mute);
	}
	.option {
		display: flex;
		gap: 0.5rem;
		align-items: flex-start;
		padding: 0.35rem 0.4rem;
		border-radius: 0.4rem;
		cursor: pointer;
		transition: background 140ms var(--ease);
	}
	.option:hover {
		background: rgba(15, 118, 110, 0.06);
	}
	.option.checked {
		background: var(--accent-soft);
	}
	.option input {
		margin-top: 0.15rem;
		flex: none;
	}
	.option-text {
		display: grid;
		min-width: 0;
	}
	.option-label {
		font-size: 0.84rem;
		font-weight: 600;
		line-height: 1.3;
	}
	.option-meta {
		font-size: 0.72rem;
		color: var(--mute);
		overflow-wrap: anywhere;
	}
	.empty {
		margin: 0.5rem 0.4rem;
		font-size: 0.82rem;
		color: var(--mute);
	}
</style>
