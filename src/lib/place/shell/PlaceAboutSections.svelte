<script lang="ts">
	/** Place sections at the end of the workspace Sources view (data sources, licences, method). */
	import type { AboutSection } from '../types.js';
	import LazyComponent from './LazyComponent.svelte';

	let { sections }: { sections: AboutSection[] } = $props();
</script>

<div class="place-about" data-testid="place-about">
	{#each sections as section (section.id)}
		<section class="pa-section" aria-labelledby="place-about-{section.id}">
			<h2 id="place-about-{section.id}">{section.label}</h2>
			<LazyComponent load={section.load} label={section.label} />
		</section>
	{/each}
</div>

<style>
	.place-about {
		display: grid;
		gap: 1rem;
		margin-top: 1.25rem;
	}

	.pa-section {
		padding: 1rem 1.1rem;
		border: 1px solid var(--line, #d5e5e1);
		border-radius: var(--radius-lg, 0.75rem);
		background: linear-gradient(180deg, #ffffff 0%, #f3faf7 100%);
		min-width: 0;
	}

	.pa-section h2 {
		font-size: 1.05rem;
		margin-bottom: 0.5rem;
	}
</style>
