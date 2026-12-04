<script lang="ts">
	/** Search and pick one indicator, grouped by theme. */
	import { THEME_ORDER, type Indicator } from './data.js';
	import { LEVEL_PLURAL, measureLabel } from './format.js';

	let {
		indicators,
		selectedId,
		onSelect
	}: { indicators: Indicator[]; selectedId: string | null; onSelect: (id: string) => void } = $props();

	const uid = $props.id();
	let query = $state('');

	const groups = $derived.by(() => {
		const q = query.trim().toLowerCase();
		const matches = (i: Indicator) =>
			!q || [i.label, i.theme, i.description, i.source_name].some((s) => s.toLowerCase().includes(q));
		return THEME_ORDER.map((theme) => ({
			theme,
			items: indicators.filter((i) => i.theme === theme && matches(i))
		})).filter((g) => g.items.length > 0);
	});
	const shown = $derived(groups.reduce((n, g) => n + g.items.length, 0));
</script>

<div class="picker">
	<label class="field" for="{uid}-search">Indicator</label>
	<input
		id="{uid}-search"
		type="search"
		placeholder="Search, e.g. care, housing, Census"
		autocomplete="off"
		aria-controls="{uid}-list"
		aria-describedby="{uid}-count"
		bind:value={query}
	/>
	<p id="{uid}-count" class="sr-only" aria-live="polite">
		{shown} of {indicators.length} indicators shown
	</p>
	<div class="picker-list" id="{uid}-list">
		{#each groups as group (group.theme)}
			<fieldset>
				<legend>{group.theme}</legend>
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
							<span class="option-meta">{measureLabel(item)} · by {LEVEL_PLURAL[item.native_resolution]}</span>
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
	}
	.empty {
		margin: 0.5rem 0.4rem;
		font-size: 0.82rem;
		color: var(--mute);
	}
	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		padding: 0;
		margin: -1px;
		overflow: hidden;
		clip: rect(0, 0, 0, 0);
		white-space: nowrap;
		border: 0;
	}
</style>
