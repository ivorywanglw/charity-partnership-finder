<script lang="ts">
	/**
	 * Ask: a one-line question becomes Place filters, shown as removable chips.
	 * Nothing changes on the map until the user presses "Apply filters".
	 * Indicator filters are real registry ids; their resolution, period and source come from the registry.
	 */
	import { place } from '#lib/place/state.svelte.js';
	import { modes } from '#lib/place/registry.js';
	import ProvenanceNote from '#lib/place/ui/ProvenanceNote.svelte';
	import { chipsFor, removeChip, toParams, useAlternative, type Alternative, type ChipKey } from './parse.js';
	import { interpret, type Interpretation } from './interpret.js';
	import { describeIndicator, describeLevels, type IndicatorSummary } from './data.js';
	import { MODE_LABELS, type ModeId } from './vocabulary.js';

	const inputId = $props.id();
	let text = $state('');
	let busy = $state(false);
	let result = $state<Interpretation | null>(null);
	let applied = $state(false);
	let indicatorInfo = $state<IndicatorSummary | null>(null);
	let request = 0;

	const available = new Set(modes.map((m) => m.id));
	const modeLabel = (id: ModeId) => {
		const label = modes.find((m) => m.id === id)?.label ?? MODE_LABELS[id];
		return available.has(id) ? label : `${label} (not available yet)`;
	};
	const chips = $derived(result ? chipsFor(result.filters, modeLabel) : []);
	const chosenIndicator = $derived(result?.filters.indicator ?? null);
	const showsCharities = $derived(result?.filters.assetTypes.includes('charity') ?? false);

	$effect(() => {
		const id = chosenIndicator;
		indicatorInfo = null;
		if (!id) return;
		let cancelled = false;
		describeIndicator(id)
			.then((info) => {
				if (!cancelled) indicatorInfo = info;
			})
			.catch(() => {
				// The source line is extra context; the chip still works without it.
			});
		return () => {
			cancelled = true;
		};
	});

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		const question = text.trim();
		if (!question) return;
		const id = ++request;
		busy = true;
		applied = false;
		const next = await interpret(question);
		if (id !== request) return;
		result = next;
		busy = false;
	}

	function remove(key: ChipKey) {
		if (!result) return;
		result = { ...result, filters: removeChip(result.filters, key) };
		applied = false;
	}

	function swap(alt: Alternative) {
		if (!result) return;
		result = { ...result, ...useAlternative(result, alt) };
		applied = false;
	}

	function apply() {
		if (!result) return;
		const { filters } = result;
		if (filters.mode && available.has(filters.mode)) place.mode = filters.mode;
		for (const [key, value] of Object.entries(toParams(filters))) place.setParam(key, value);
		applied = true;
	}

	function clear() {
		request++;
		busy = false;
		result = null;
		applied = false;
		text = '';
	}
</script>

<div class="ask">
	<form class="ask-form" onsubmit={submit}>
		<label for={inputId}>Ask about this place</label>
		<div class="row">
			<input
				id={inputId}
				type="text"
				bind:value={text}
				maxlength="300"
				autocomplete="off"
				placeholder="e.g. older people's services near E1 with high deprivation"
			/>
			<button type="submit" class="secondary" disabled={busy || !text.trim()} aria-busy={busy}>
				{busy ? 'Reading…' : 'Interpret'}
			</button>
		</div>
		<p class="hint">Your question becomes filters you can check before anything on the map changes.</p>
	</form>

	{#if result}
		<div class="result" aria-live="polite">
			<p class="how">
				{#if result.source === 'model'}
					Interpreted by {result.model ?? 'the language model'} and checked against the filter list.
				{:else}
					Interpreted by keyword matching.
				{/if}
				{#if result.fallback}<span class="fallback">{result.fallback}</span>{/if}
			</p>

			{#if chips.length}
				<ul class="chips" aria-label="Filters from your question">
					{#each chips as chip (chip.key)}
						<li class="chip">
							<span>{chip.label}</span>
							<button type="button" class="chip-x" aria-label="Remove filter: {chip.label}" onclick={() => remove(chip.key)}>
								<span aria-hidden="true">×</span>
							</button>
						</li>
					{/each}
				</ul>
			{:else}
				<p class="empty">
					No filters recognised. Try naming a need (older people, deprivation), a kind of place (libraries, GP
					practices), a borough or a postcode district such as E1.
				</p>
			{/if}

			{#if result.alternatives.length}
				<ul class="alts">
					{#each result.alternatives as alt (alt.key + alt.value)}
						<li>
							Also mentioned: {alt.label}.
							<button type="button" class="link" onclick={() => swap(alt)}>Use instead</button>
						</li>
					{/each}
				</ul>
			{/if}

			{#if indicatorInfo && indicatorInfo.id === chosenIndicator}
				<div class="source">
					<p class="note">
						{indicatorInfo.label}: {describeLevels(indicatorInfo)} Period: {indicatorInfo.period}.
					</p>
					<ProvenanceNote provenance={indicatorInfo.provenance} />
				</div>
			{/if}

			{#if showsCharities}
				<p class="note">Charities are shown at their registered address, not a service location.</p>
			{/if}

			{#each result.notes as note}
				<p class="note">{note}</p>
			{/each}

			<div class="actions">
				<button type="button" class="accent" onclick={apply} disabled={!chips.length}>Apply filters</button>
				<button type="button" class="ghost" onclick={clear}>Clear</button>
			</div>
			<p class="hint">Applying replaces filters set by an earlier question.</p>
			{#if applied}
				<p class="applied" role="status">Filters applied.</p>
			{/if}
		</div>
	{/if}
</div>

<style>
	.ask {
		display: grid;
		gap: 0.6rem;
	}
	.ask-form {
		display: grid;
		gap: 0.3rem;
	}
	label {
		font-size: 0.7rem;
		font-weight: 700;
		letter-spacing: 0.04em;
		text-transform: uppercase;
		color: var(--mute);
	}
	.row {
		display: flex;
		gap: 0.4rem;
	}
	.row input {
		flex: 1;
		min-width: 0;
	}
	.row button {
		flex: none;
	}
	.row button:disabled:not([aria-busy='true']),
	.actions button:disabled {
		cursor: not-allowed;
	}
	.hint,
	.how,
	.note,
	.empty,
	.alts {
		margin: 0;
		font-size: 0.78rem;
		color: var(--mute);
	}
	.result {
		display: grid;
		gap: 0.5rem;
		padding: 0.65rem 0.75rem;
		border: 1px solid var(--line);
		border-radius: var(--radius);
		background: var(--surface);
	}
	.fallback {
		display: block;
		color: #9a3412;
	}
	.source {
		display: grid;
		gap: 0.2rem;
	}
	.chips,
	.alts {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: 0.35rem;
	}
	.chip {
		display: inline-flex;
		align-items: center;
		gap: 0.15rem;
		padding: 0.15rem 0.2rem 0.15rem 0.55rem;
		border: 1px solid #99f6e4;
		border-radius: 999px;
		background: var(--accent-soft);
		color: var(--accent-ink);
		font-size: 0.78rem;
		font-weight: 600;
	}
	.chip-x {
		display: inline-grid;
		place-items: center;
		width: 1.4rem;
		height: 1.4rem;
		padding: 0;
		border-radius: 999px;
		background: transparent;
		color: var(--accent-ink);
		font-size: 1rem;
		line-height: 1;
	}
	.chip-x:hover:not(:disabled) {
		background: rgba(15, 118, 110, 0.14);
	}
	.alts {
		display: grid;
		gap: 0.2rem;
	}
	.link {
		padding: 0;
		border: none;
		background: none;
		color: var(--accent-ink);
		font-size: inherit;
		font-weight: 600;
		text-decoration: underline;
		text-underline-offset: 0.15em;
	}
	.link:hover:not(:disabled) {
		background: none;
		color: var(--accent);
	}
	.actions {
		display: flex;
		gap: 0.4rem;
		flex-wrap: wrap;
	}
	.applied {
		margin: 0;
		font-size: 0.8rem;
		font-weight: 600;
		color: var(--accent-ink);
	}
</style>
