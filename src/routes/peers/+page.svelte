<script lang="ts">
	import { enhance } from '$app/forms';
	import { fundingLink } from '#lib/funding/handoff.ts';

	let { form } = $props();
	let busy = $state(false);

	function fillDemo(
		e: MouseEvent & { currentTarget: HTMLButtonElement },
		values: { name?: string; number?: string; postcode?: string; purpose?: string }
	) {
		const formEl = e.currentTarget.form;
		if (!formEl) return;
		(formEl.elements.namedItem('name') as HTMLInputElement).value = values.name ?? '';
		(formEl.elements.namedItem('number') as HTMLInputElement).value = values.number ?? '';
		(formEl.elements.namedItem('postcode') as HTMLInputElement).value = values.postcode ?? '';
		(formEl.elements.namedItem('purpose') as HTMLInputElement).value = values.purpose ?? '';
		formEl.requestSubmit();
	}
</script>

<svelte:head><title>Peers — Steward Kit</title></svelte:head>

<header class="page-head">
	<p class="eyebrow">01 · Peers</p>
	<h1>Charity Peer Finder</h1>
	<p class="lede">
		Look up a registered charity or describe what you do. Match on purpose, size and distance for
		partnerships and benchmarking.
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
		<div class="grid-fields">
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

		<div class="actions">
			<button disabled={busy}>{busy ? 'Searching…' : 'Find peers'}</button>
			<div class="demo-row muted">
				<span>Try</span>
				<button
					type="button"
					class="secondary"
					onclick={(e) =>
						fillDemo(e, {
							number: '220949',
							postcode: 'E2 7DG',
							purpose: 'refugees advice'
						})}>Red Cross near E2</button
				>
				<button
					type="button"
					class="secondary"
					onclick={(e) =>
						fillDemo(e, {
							postcode: 'E2 7DG',
							purpose: 'food poverty community'
						})}>Food / poverty nearby</button
				>
			</div>
		</div>
	</form>

	{#if form?.error}<p class="error" role="alert">{form.error}</p>{/if}
</section>

{#if form?.focus}
	<section class="section">
		<h2>Focus charity</h2>
		<article class="result">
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
		</article>
	</section>
{/if}

{#if form?.peers}
	<section class="section">
		<h2>Suggested peers</h2>
		<p class="lede">{form.note}</p>
		{#if form.peers.length === 0}
			<p class="muted">No close matches — try broader purpose words or a London postcode.</p>
		{:else}
			<div class="grid-2">
				{#each form.peers as peer}
					<article class="result">
						<h3>{peer.name}</h3>
						<div class="meta">
							<span class="chip">{peer.area}</span>
							<span class="chip">{peer.sizeBand}</span>
							{#if peer.distanceKm != null}
								<span class="chip">{peer.distanceKm} km</span>
							{/if}
							<span class="chip ok">match {Math.round(peer.score)}</span>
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
			Seed peers mix public register examples with labelled demo organisations. Never paste personal
			data here.
		</p>
	</section>
{/if}

{#if form?.peers?.length}
	<section class="section workspace">
		<p class="eyebrow">YOUR NEXT STEP</p>
		<h2>Find funding for your next project</h2>
		<p class="lede">Take these peers to Funders. Add your budget and project plans to compare programmes and see who has supported similar organisations.</p>
		<a class="button" href={fundingLink(form.focus, form.peers, form.purpose || form.focus?.description || '')}>Explore funders for these peers →</a>
	</section>
{/if}
