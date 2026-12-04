<script lang="ts">
	/** (b) Correct declared operating areas: borough multi-select against the register's list. */
	import { LONDON_BOROUGHS } from '#lib/place/boroughs.js';
	import { areaChanges, boroughName, sortCodes, toggleCode } from './logic.js';

	let {
		value = $bindable(),
		declared
	}: { value: { codes: string[]; notes: string }; declared: string[] | null } = $props();

	const uid = $props.id();
	const total = LONDON_BOROUGHS.length;
	let filter = $state('');

	const visible = $derived(
		filter.trim()
			? LONDON_BOROUGHS.filter((b) => b.name.toLowerCase().includes(filter.trim().toLowerCase()))
			: LONDON_BOROUGHS
	);
	const changes = $derived(areaChanges(declared, value.codes));
	const declaredSet = $derived(new Set(declared ?? []));
	const names = (codes: string[]) => codes.map(boroughName).join(', ');

	function toggle(code: string) {
		value = { ...value, codes: toggleCode(value.codes, code) };
	}
	function reset() {
		value = { ...value, codes: sortCodes(declared ?? []) };
	}
	function clearAll() {
		value = { ...value, codes: [] };
	}
</script>

<div class="areas">
	<p class="hint">
		Until you declare areas, the map places this charity at its registered address. Registered
		address, not a service location.
	</p>

	<p class="register-line">
		<span class="label">On the register:</span>
		{#if declared === null}
			<span class="tag nodata">No data</span>
			<span class="muted">The register lists no London operating areas for this charity.</span>
		{:else}
			<span>{declared.length} of {total} London boroughs</span>
			<span class="muted">({names(declared)})</span>
		{/if}
	</p>

	<fieldset>
		<legend>Boroughs where you deliver services</legend>
		<div class="tools">
			<label class="filter" for="{uid}-filter">
				<span class="visually-hidden">Filter boroughs by name</span>
				<input
					id="{uid}-filter"
					type="search"
					placeholder="Filter boroughs"
					bind:value={filter}
					autocomplete="off"
				/>
			</label>
			<button type="button" class="secondary" onclick={reset}>Reset to the register list</button>
			<button type="button" class="ghost" onclick={clearAll} disabled={value.codes.length === 0}>
				Clear all
			</button>
		</div>

		{#if visible.length === 0}
			<p class="muted">No borough matches “{filter}”.</p>
		{:else}
			<ul class="grid">
				{#each visible as b (b.code)}
					<li>
						<label class="option" class:on={value.codes.includes(b.code)}>
							<input
								type="checkbox"
								checked={value.codes.includes(b.code)}
								onchange={() => toggle(b.code)}
							/>
							<span>{b.name}</span>
							{#if declaredSet.has(b.code)}<span
									class="tag reg"
									title="Listed on the register (illustrative)"
								>
									Register
								</span>{/if}
						</label>
					</li>
				{/each}
			</ul>
		{/if}
	</fieldset>

	<div class="summary" aria-live="polite">
		<p><strong>{value.codes.length} of {total}</strong> London boroughs selected.</p>
		{#if changes.added.length || changes.removed.length}
			<p class="muted">
				{#if changes.added.length}Added compared with the register: {names(changes.added)}.{/if}
				{#if changes.removed.length}Removed: {names(changes.removed)}.{/if}
			</p>
		{:else}
			<p class="muted">Same as the register list.</p>
		{/if}
	</div>

	<label class="field" for="{uid}-notes">Anything else about where you work (optional)</label>
	<textarea
		id="{uid}-notes"
		rows="2"
		maxlength="2000"
		placeholder="For example: outreach sessions in north Haringey on Tuesdays"
		bind:value={value.notes}></textarea>
</div>

<style>
	.areas {
		display: grid;
		gap: 0.6rem;
	}
	.hint,
	.register-line,
	.summary p {
		margin: 0;
	}
	.hint {
		color: var(--mute);
		font-size: 0.82rem;
	}
	.register-line {
		display: flex;
		flex-wrap: wrap;
		gap: 0.35rem;
		align-items: baseline;
		font-size: 0.88rem;
	}
	.label {
		font-weight: 600;
	}
	.tag.nodata {
		background: repeating-linear-gradient(135deg, #f1f5f9 0 4px, #e2e8f0 4px 8px);
		border-color: #cbd5e1;
		color: #334155;
	}
	fieldset {
		margin: 0;
		padding: 0.6rem 0.75rem 0.75rem;
		border: 1px solid var(--line);
		border-radius: var(--radius);
		background: var(--surface-strong);
		min-width: 0;
	}
	legend {
		padding: 0 0.25rem;
		font-size: 0.85rem;
		font-weight: 600;
	}
	.tools {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		align-items: center;
		margin-bottom: 0.6rem;
	}
	.filter {
		flex: 1 1 12rem;
	}
	.grid {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(13rem, 1fr));
		gap: 0.3rem;
	}
	.option {
		display: flex;
		align-items: center;
		gap: 0.45rem;
		padding: 0.3rem 0.45rem;
		border: 1px solid transparent;
		border-radius: var(--radius);
		font-size: 0.86rem;
		cursor: pointer;
	}
	.option:hover {
		background: var(--panel);
	}
	.option.on {
		background: #f0fdfa;
		border-color: #99f6e4;
	}
	.option .tag {
		margin-left: auto;
	}
	.tag.reg {
		font-size: 0.65rem;
		padding: 0.05rem 0.35rem;
	}
	.summary {
		display: grid;
		gap: 0.15rem;
		font-size: 0.88rem;
	}
	textarea {
		font: inherit;
		font-size: 0.9rem;
		color: var(--ink);
		border: 1px solid var(--line-strong);
		border-radius: var(--radius);
		padding: 0.5rem 0.65rem;
		background: var(--surface-strong);
		width: 100%;
		resize: vertical;
	}
	textarea:focus {
		outline: none;
		border-color: var(--accent);
		box-shadow: 0 0 0 3px rgba(15, 118, 110, 0.14);
	}
	.visually-hidden {
		position: absolute;
		width: 1px;
		height: 1px;
		margin: -1px;
		overflow: hidden;
		clip: rect(0 0 0 0);
		white-space: nowrap;
	}
</style>
