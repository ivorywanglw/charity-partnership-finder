<script lang="ts">
	import { enhance } from '$app/forms';

	let { data, form } = $props();
	let busy = $state(false);
</script>

<svelte:head><title>Rules — Steward Kit</title></svelte:head>

<section class="panel">
	<p class="eyebrow">Module 02 · Rules</p>
	<h1>Clear Trustee Guidance</h1>
	<p class="lede">
		Small boards often mix up Charity Commission requirements with their own governance choices.
		Each card splits <strong>must do</strong> from <strong>can decide</strong>.
	</p>

	<div class="grid-2">
		{#each data.items as item}
			<article class="card">
				<h3>{item.topic}</h3>
				<div class="meta">
					<span class="chip must">Must do</span>
				</div>
				<p>{item.mustDo}</p>
				<div class="meta">
					<span class="chip decide">Board can decide</span>
				</div>
				<p>{item.canDecide}</p>
				<p class="muted"><strong>Ask next:</strong> {item.askNext}</p>
				<p class="muted">{item.source}</p>
			</article>
		{/each}
	</div>
</section>

<section class="panel">
	<h2>Light onboarding path</h2>
	<p class="lede">
		Replace the unread printout pack with a short path a new trustee can revisit after meeting one.
	</p>
	<div class="timeline">
		{#each data.onboarding as step}
			<article>
				<div class="when">{step.when}</div>
				<div>
					<h3 style="margin: 0 0 0.25rem; font-size: 1.05rem;">{step.title}</h3>
					<p class="muted" style="margin: 0;">{step.detail}</p>
				</div>
			</article>
		{/each}
	</div>
</section>

<section class="panel">
	<h2>Plain-English explainer</h2>
	<p class="lede">Optional AI summary of the cards above — not a substitute for official guidance.</p>
	<form
		class="stack"
		method="POST"
		action="?/explain"
		use:enhance={() => {
			busy = true;
			return async ({ update }) => {
				await update({ reset: false });
				busy = false;
			};
		}}
	>
		<label
			>Focus topic
			<select name="topic">
				{#each data.items as item}
					<option value={item.id} selected={form?.topic === item.id}>{item.topic}</option>
				{/each}
			</select>
		</label>
		<label
			>Your situation (no personal data)
			<textarea
				name="question"
				placeholder="e.g. Can we pay a trustee for graphic design work?"
				>{form?.question ?? ''}</textarea
			>
		</label>
		<button disabled={busy}>{busy ? 'Explaining…' : 'Explain in plain English'}</button>
	</form>
	{#if form?.error}<p class="error" role="alert">{form.error}</p>{/if}
	{#if form?.answer}
		<h3>Explainer</h3>
		<div class="answer">{form.answer}</div>
	{/if}
	<p class="notice">
		Do not paste confidential case details. Local AI needs
		<code>.env.development.local</code> from the project Environment page — never commit secrets.
	</p>
</section>
