<script lang="ts">
	import { enhance } from '$app/forms';

	let { form } = $props();
	let busy = $state(false);
</script>

<svelte:head><title>Peers — Steward Kit</title></svelte:head>

<section class="panel">
	<p class="eyebrow">Module 01 · Peers</p>
	<h1>Charity Peer Finder</h1>
	<p class="lede">
		Look up a registered charity or describe what you do. We match purpose tags, income band and
		distance for partnerships and benchmarking.
	</p>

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
		<div class="grid-2">
			<label
				>Charity name
				<input name="name" value={form?.name ?? ''} placeholder="e.g. British Red Cross" />
			</label>
			<label
				>Charity number
				<input name="number" value={form?.number ?? ''} placeholder="e.g. 220949" />
			</label>
			<label
				>Your postcode
				<input name="postcode" value={form?.postcode ?? 'E2 7DG'} placeholder="E2 7DG" />
			</label>
			<label
				>Purpose keywords
				<input
					name="purpose"
					value={form?.purpose ?? ''}
					placeholder="e.g. refugees advice housing"
				/>
			</label>
		</div>
		<button disabled={busy}>{busy ? 'Searching…' : 'Find peers'}</button>
		<div class="demo-row muted">
			<span>Try:</span>
			<button
				type="button"
				class="secondary"
				onclick={(e) => {
					const formEl = (e.currentTarget as HTMLButtonElement).form;
					if (!formEl) return;
					(formEl.elements.namedItem('name') as HTMLInputElement).value = '';
					(formEl.elements.namedItem('number') as HTMLInputElement).value = '220949';
					(formEl.elements.namedItem('postcode') as HTMLInputElement).value = 'E2 7DG';
					(formEl.elements.namedItem('purpose') as HTMLInputElement).value = 'refugees advice';
					formEl.requestSubmit();
				}}>British Red Cross near E2</button
			>
			<button
				type="button"
				class="secondary"
				onclick={(e) => {
					const formEl = (e.currentTarget as HTMLButtonElement).form;
					if (!formEl) return;
					(formEl.elements.namedItem('name') as HTMLInputElement).value = '';
					(formEl.elements.namedItem('number') as HTMLInputElement).value = '';
					(formEl.elements.namedItem('postcode') as HTMLInputElement).value = 'E2 7DG';
					(formEl.elements.namedItem('purpose') as HTMLInputElement).value =
						'food poverty community';
					formEl.requestSubmit();
				}}>Food / poverty near Bethnal Green</button
			>
		</div>
	</form>

	{#if form?.error}<p class="error" role="alert">{form.error}</p>{/if}
</section>

{#if form?.focus}
	<section class="panel">
		<h2>Focus charity</h2>
		<div class="card">
			<h3>{form.focus.name}</h3>
			<div class="meta">
				<span class="chip">#{form.focus.number}</span>
				{#if form.focus.income != null}
					<span class="chip">£{Math.round(form.focus.income).toLocaleString('en-GB')} income</span>
				{/if}
				{#if form.focus.postcode}<span class="chip">{form.focus.postcode}</span>{/if}
				<span class="chip">{form.focus.source}</span>
			</div>
			<p class="muted">{form.focus.description || 'No description returned.'}</p>
			{#if form.focus.tags?.length}
				<div class="meta">
					{#each form.focus.tags as tag}<span class="chip ok">{tag}</span>{/each}
				</div>
			{/if}
		</div>
	</section>
{/if}

{#if form?.peers}
	<section class="panel">
		<h2>Suggested peers</h2>
		<p class="muted">{form.note}</p>
		{#if form.peers.length === 0}
			<p>No close matches in the demo set — try broader purpose words or a London postcode.</p>
		{:else}
			<div class="grid-2" style="margin-top: 0.85rem;">
				{#each form.peers as peer}
					<article class="card">
						<h3>{peer.name}</h3>
						<div class="meta">
							<span class="chip">{peer.area}</span>
							<span class="chip">{peer.sizeBand}</span>
							{#if peer.distanceKm != null}
								<span class="chip">{peer.distanceKm} km</span>
							{/if}
							<span class="chip ok">score {Math.round(peer.score)}</span>
						</div>
						<p class="muted">{peer.purpose}</p>
						{#if peer.sharedTags.length}
							<div class="meta">
								{#each peer.sharedTags as tag}<span class="chip">{tag}</span>{/each}
							</div>
						{/if}
						<p class="muted">
							<a
								href="https://findthatcharity.uk/orgid/GB-CHC-{peer.number}"
								target="_blank"
								rel="noreferrer">Open on Find that Charity</a
							>
						</p>
					</article>
				{/each}
			</div>
		{/if}
		<p class="notice">
			Seed peers mix public register examples with clearly labelled demo organisations. Never paste
			personal data into this tool.
		</p>
	</section>
{/if}
