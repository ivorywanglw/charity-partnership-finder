<script lang="ts">
	import { enhance } from '$app/forms';

	let { data, form } = $props();
	let busy = $state(false);

	const byCategory = $derived(
		Object.entries(
			data.tools.reduce<Record<string, typeof data.tools>>((acc, tool) => {
				(acc[tool.category] ??= []).push(tool);
				return acc;
			}, {})
		)
	);
</script>

<svelte:head><title>Stack — Steward Kit</title></svelte:head>

<header class="page-head">
	<p class="eyebrow">04 · Stack</p>
	<h1>Tech Stack Optimiser</h1>
	<p class="lede">
		Tick what you already pay for. We’ll flag overlaps and point to nonprofit discounts often listed
		on Charity Digital.
	</p>
</header>

<section class="workspace">
	<form
		class="stack"
		method="POST"
		use:enhance={() => {
			busy = true;
			return async ({ update }) => {
				await update({ reset: false });
				busy = false;
			};
		}}
	>
		{#each byCategory as [category, tools]}
			<div class="category">
				<h2>{category}</h2>
				<div class="check-list">
					{#each tools as tool}
						<label>
							<input
								type="checkbox"
								name="tool"
								value={tool.id}
								checked={form?.selected?.includes(tool.id)}
							/>
							<span>
								<strong>{tool.name}</strong>
								<span class="muted"> — {tool.goodFor}</span>
							</span>
						</label>
					{/each}
				</div>
			</div>
		{/each}

		<div class="sticky-actions">
			<button disabled={busy}>{busy ? 'Reviewing…' : 'Spot overlaps & discounts'}</button>
		</div>
	</form>
</section>

{#if form?.overlaps}
	<section class="section">
		<h2>Overlaps</h2>
		{#if form.overlaps.length === 0}
			<p class="muted">No obvious duplicates in what you ticked.</p>
		{:else}
			<div class="grid-2">
				{#each form.overlaps as row}
					<article class="result">
						<h3>{row.a} + {row.b}</h3>
						<p class="muted">{row.category} — you may be paying twice for the same job.</p>
					</article>
				{/each}
			</div>
		{/if}
	</section>
{/if}

{#if form?.discounts}
	<section class="section">
		<h2>Discounts & watch-outs</h2>
		<div class="grid-2">
			{#each form.discounts as row}
				<article class="result">
					<h3>{row.name}</h3>
					<p><span class="chip ok">Check</span> {row.hint}</p>
					<p class="muted"><strong>Good for:</strong> {row.goodFor}</p>
					<p class="muted"><strong>Watch out:</strong> {row.watchOut}</p>
				</article>
			{/each}
		</div>
		<p class="notice">
			Confirm current offers on
			<a href="https://www.charitydigital.org.uk/" target="_blank" rel="noreferrer">Charity Digital</a>
			or the vendor’s nonprofit programme — listings change.
		</p>
	</section>
{/if}
