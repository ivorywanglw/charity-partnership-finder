<script lang="ts">
	import { enhance } from '$app/forms';

	let { data, form } = $props();
	let busy = $state(false);
</script>

<svelte:head><title>Safety — Steward Kit</title></svelte:head>

<header class="page-head">
	<p class="eyebrow">03 · Safety</p>
	<h1>Cyber resilience, briefly</h1>
	<p class="lede">
		Five actions a trustee can own, plain questions for IT providers, and a scam walkthrough for
		shared inboxes.
	</p>
</header>

<section class="section" style="margin-top: 0;">
	<div class="grid-2">
		{#each data.actions as action, i}
			<article class="item">
				<span class="step-num">{i + 1}</span>
				<h3>{action.title}</h3>
				<p class="muted">{action.why}</p>
				<p><strong>Do this:</strong> {action.doThis}</p>
				<p class="muted"><strong>Owner:</strong> {action.owner}</p>
			</article>
		{/each}
	</div>
</section>

<section class="section">
	<h2>Ask your IT provider</h2>
	<p class="lede">Turn technical worries into plain questions, with good answers and red flags.</p>
	<div class="grid-2">
		{#each data.questions as q}
			<article class="item">
				<h3>{q.question}</h3>
				<p><span class="chip ok">Good answer</span> {q.good}</p>
				<p><span class="chip warn">Red flag</span> {q.redFlag}</p>
			</article>
		{/each}
	</div>
</section>

<section class="section">
	<h2>Scam Spotter</h2>
	<p class="lede">
		Paste a suspicious email or payment request (redact names and account numbers). Get a short
		walkthrough before you act.
	</p>
	<div class="workspace">
		<form
			class="stack"
			method="POST"
			action="?/scam"
			use:enhance={() => {
				busy = true;
				return async ({ update }) => {
					await update({ reset: false });
					busy = false;
				};
			}}
		>
			<label
				>Suspicious message
				<textarea name="message" placeholder="Paste the email text here (demo / made-up only)…"
					>{form?.message ?? ''}</textarea
				>
			</label>
			<button disabled={busy}>{busy ? 'Checking…' : 'Walk me through it'}</button>
		</form>
		{#if form?.error}<p class="error" role="alert">{form.error}</p>{/if}
		{#if form?.answer}
			<div class="answer">{form.answer}</div>
		{/if}
	</div>
	<p class="notice">
		Use made-up invoices for demos. Never send passwords, card numbers or confidential case notes to
		an LLM.
	</p>
</section>
