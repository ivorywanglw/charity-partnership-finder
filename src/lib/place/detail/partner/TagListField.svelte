<script lang="ts">
	/** Tag list (controlled vocabulary + your own tags) and free text. Used for (c) and (d). */
	import type { TagOption, TagSet } from './data.js';
	import { addCustomTag, removeCustomTag, tagCount, toggleTag } from './logic.js';

	let {
		value = $bindable(),
		vocabulary,
		legend,
		hint = '',
		notesLabel,
		notesPlaceholder = ''
	}: {
		value: TagSet;
		vocabulary: TagOption[];
		legend: string;
		hint?: string;
		notesLabel: string;
		notesPlaceholder?: string;
	} = $props();

	const uid = $props.id();
	let draftTag = $state('');
	let message = $state('');
	let addInput: HTMLInputElement | null = $state(null);

	function add() {
		const { set, added } = addCustomTag(value, draftTag, vocabulary);
		if (!draftTag.trim()) {
			message = 'Type a tag first.';
		} else if (!added) {
			message = `“${draftTag.trim()}” is already selected.`;
		} else {
			value = set;
			message = `Added “${draftTag.trim()}”.`;
			draftTag = '';
		}
		addInput?.focus();
	}

	function onKeydown(event: KeyboardEvent) {
		if (event.key === 'Enter') {
			event.preventDefault();
			add();
		}
	}

	function remove(tag: string) {
		value = removeCustomTag(value, tag);
		message = `Removed “${tag}”.`;
		addInput?.focus();
	}
</script>

<fieldset class="tagfield" aria-describedby={hint ? `${uid}-hint` : undefined}>
	<legend>{legend} <span class="count">({tagCount(value)} selected)</span></legend>
	{#if hint}<p class="hint" id="{uid}-hint">{hint}</p>{/if}

	<ul class="chips">
		{#each vocabulary as option (option.id)}
			<li>
				<label class="chip" class:on={value.tags.includes(option.id)}>
					<input
						type="checkbox"
						checked={value.tags.includes(option.id)}
						onchange={() => (value = toggleTag(value, option.id))}
					/>
					{option.label}
				</label>
			</li>
		{/each}
	</ul>

	{#if value.custom_tags.length}
		<ul class="chips custom" aria-label="Your own tags">
			{#each value.custom_tags as tag (tag)}
				<li class="chip on own">
					<span>{tag}</span>
					<button
						type="button"
						class="remove"
						aria-label="Remove tag {tag}"
						onclick={() => remove(tag)}
					>
						×
					</button>
				</li>
			{/each}
		</ul>
	{/if}

	<div class="add">
		<label class="field" for="{uid}-add">Add your own tag</label>
		<div class="row">
			<input
				bind:this={addInput}
				bind:value={draftTag}
				id="{uid}-add"
				type="text"
				maxlength="40"
				autocomplete="off"
				onkeydown={onKeydown}
			/>
			<button type="button" class="secondary" onclick={add}>Add tag</button>
		</div>
		<p class="status" role="status">{message}</p>
	</div>

	<label class="field" for="{uid}-notes">{notesLabel}</label>
	<textarea
		id="{uid}-notes"
		rows="3"
		maxlength="2000"
		placeholder={notesPlaceholder}
		bind:value={value.notes}></textarea>
</fieldset>

<style>
	.tagfield {
		display: grid;
		gap: 0.55rem;
		margin: 0;
		padding: 0.6rem 0.75rem 0.75rem;
		border: 1px solid var(--line);
		border-radius: var(--radius);
		background: var(--surface-strong);
		min-width: 0;
	}
	legend {
		padding: 0 0.25rem;
		font-size: 0.9rem;
		font-weight: 600;
	}
	.count {
		font-weight: 500;
		color: var(--mute);
		font-size: 0.8rem;
	}
	.hint,
	.status {
		margin: 0;
		color: var(--mute);
		font-size: 0.82rem;
	}
	.status:empty {
		display: none;
	}
	.chips {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-wrap: wrap;
		gap: 0.35rem;
	}
	.chip {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		padding: 0.25rem 0.6rem 0.25rem 0.45rem;
		border: 1px solid var(--line-strong);
		border-radius: 999px;
		background: var(--surface);
		font-size: 0.82rem;
		cursor: pointer;
		transition:
			background 140ms var(--ease),
			border-color 140ms var(--ease);
	}
	.chip:hover {
		background: var(--panel);
	}
	.chip.on {
		background: var(--accent-soft);
		border-color: #5eead4;
		color: var(--accent-ink);
	}
	.chip:has(input:focus-visible) {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
	.chip input {
		width: 0.95rem;
		height: 0.95rem;
	}
	.chip input:focus-visible {
		outline: none;
	}
	.chip.own {
		cursor: default;
		padding-left: 0.65rem;
		padding-right: 0.25rem;
		border-style: dashed;
	}
	.remove {
		padding: 0 0.4rem;
		line-height: 1.4;
		border-radius: 999px;
		background: transparent;
		color: var(--accent-ink);
		font-size: 0.95rem;
	}
	.remove:hover:not(:disabled) {
		background: rgba(15, 118, 110, 0.12);
	}
	.add {
		display: grid;
		gap: 0.3rem;
	}
	.row {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
	}
	.row input {
		flex: 1 1 14rem;
		width: auto;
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
</style>
