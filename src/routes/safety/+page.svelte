<script lang="ts">
	import { enhance } from '$app/forms';

	let { data, form } = $props();
	let busy = $state(false);
</script>

<svelte:head><title>Safety — Steward Kit</title></svelte:head>

<section class="panel">
	<p class="eyebrow">Module 03 · Safety</p>
	<h1>Cyber resilience, briefly</h1>
	<p class="lede">
		Five actions a trustee or manager can understand and own — without reading a full NCSC bulletin
		first.
	</p>
	<div class="grid-2">
		{#each data.actions as action, i}
			<article class="card">
				<div class="meta"><span class="chip">{i + 1}</span></div>
				<h3>{action.title}</h3>
				<p>{action.why}</p>
				<p><strong>Do this:</strong> {action.doThis}</p>
				<p class="muted"><strong>Owner:</strong> {action.owner}</p>
			</article>
		{/each}
	</div>
</section>

<section class="panel">
	<h2>IT provider questions</h2>
	<p class="lede">Turn technical worries into plain questions, with good answers and red flags.</p>
	<div class="grid-2">
		{#each data.questions as q}
			<article class="card">
				<h3>{q.question}</h3>
				<p><span class="chip ok">Good answer</span> {q.good}</p>
				<p><span class="chip warn">Red flag</span> {q.redFlag}</p>
			</article>
		{/each}
	</div>
</section>

<section class="panel">
	<h2>Scam Spotter</h2>
	<p class="lede">
		Paste a suspicious email or payment request (redact names and account numbers). Get a short
		walkthrough before you act.
	</p>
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
		<h3>What to check</h3>
		<div class="answer">{form.answer}</div>
	{/if}
	<p class="notice">
		For demos, use made-up invoices. Never send real passwords, card numbers or confidential case
		notes to an LLM.
	</p>
</section>
