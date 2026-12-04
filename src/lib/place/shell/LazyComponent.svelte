<script lang="ts">
	/** Loads an extension component (mode, section or tool) on first render, with calm fallbacks. */
	import type { Component } from 'svelte';

	let {
		load,
		label,
		props = {}
	}: {
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		load: () => Promise<{ default: Component<any> }>;
		label: string;
		props?: Record<string, unknown>;
	} = $props();

	const loading = $derived(load());
</script>

{#await loading}
	<p class="lazy-note" aria-live="polite">Loading {label}…</p>
{:then mod}
	<mod.default {...props} />
{:catch}
	<p class="lazy-note lazy-error" role="alert">{label} could not be loaded. Try again later.</p>
{/await}

<style>
	.lazy-note {
		margin: 0.35rem 0;
		font-size: 0.8rem;
		color: var(--mute, #5b736e);
	}

	.lazy-error {
		color: var(--danger, #b91c1c);
	}
</style>
