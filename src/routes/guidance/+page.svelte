<script lang="ts">
	import { enhance } from '$app/forms';

	let { data, form } = $props();
	let busy = $state(false);
</script>

<svelte:head><title>Rules — Steward Kit</title></svelte:head>

<header class="page-head">
	<p class="eyebrow">02 · Rules</p>
	<h1>Clear Trustee Guidance</h1>
	<p class="lede">
		See what the Charity Commission requires, and what your board can decide for itself — then a short
		onboarding path for new trustees.
	</p>
</header>

<section class="section" style="margin-top: 0;">
	<div class="grid-2">
		{#each data.items as item}
			<article class="item">
				<h3>{item.topic}</h3>
				<div class="split">
					<div class="split-block must">
						<strong>Must do</strong>
						{item.mustDo}
					</div>
					<div class="split-block decide">
						<strong>Board can decide</strong>
						{item.canDecide}
					</div>
				</div>
				<p class="muted" style="margin-top: 0.7rem;"><strong>Ask next:</strong> {item.askNext}</p>
				<p class="muted">{item.source}</p>
			</article>
		{/each}
	</div>
</section>

<section class="section">
	<h2>Light onboarding path</h2>
	<p class="lede">A short path a new trustee can revisit after meeting one — instead of a printout pile.</p>
	<div class="timeline">
		{#each data.onboarding as step}
			<article>
				<div class="when">{step.when}</div>
				<div>
					<h3 style="font-size: 1.05rem; margin-bottom: 0.25rem;">{step.title}</h3>
					<p class="muted" style="margin: 0;">{step.detail}</p>
				</div>
			</article>
		{/each}
	</div>
</section>

<section class="section">
	<h2>Plain-English explainer</h2>
	<p class="lede">Optional AI summary of the cards above — not a substitute for official guidance.</p>
	<div class="workspace">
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
			<div class="answer">{form.answer}</div>
		{/if}
	</div>
	<p class="notice">
		Do not paste confidential case details. Local AI needs
		<code>.env.development.local</code> — never commit secrets.
	</p>
</section>
