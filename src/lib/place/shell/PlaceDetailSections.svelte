<script lang="ts">
	/** Place detail sections inside the workspace's selected-peer card. Each loads when opened. */
	import type { CharityRef, DetailSection } from '../types.js';
	import LazyComponent from './LazyComponent.svelte';

	let { sections, charity }: { sections: DetailSection[]; charity: CharityRef } = $props();

	let opened = $state<string[]>([]);

	function onToggle(id: string, e: Event) {
		const open = (e.currentTarget as HTMLDetailsElement).open;
		if (open && !opened.includes(id)) opened = [...opened, id];
	}
</script>

<div class="place-detail" role="group" aria-label="Place details for {charity.name}">
	{#each sections as section (section.id)}
		<details class="pd-section" ontoggle={(e) => onToggle(section.id, e)}>
			<summary>{section.label}</summary>
			{#if opened.includes(section.id)}
				<div class="pd-body">
					<LazyComponent load={section.load} label={section.label} props={{ charity }} />
				</div>
			{/if}
		</details>
	{/each}
</div>

<style>
	.place-detail {
		display: grid;
		gap: 0.3rem;
		margin-top: 0.55rem;
		padding-top: 0.5rem;
		border-top: 1px dashed var(--line-strong, #b8d0ca);
		max-height: 34vh;
		overflow: auto;
	}

	.pd-section summary {
		cursor: pointer;
		font-size: 0.8rem;
		font-weight: 650;
		color: var(--accent-ink, #115e59);
		padding: 0.15rem 0;
	}

	.pd-body {
		padding: 0.35rem 0 0.25rem;
		font-size: 0.82rem;
	}
</style>
