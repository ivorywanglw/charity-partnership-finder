<script lang="ts">
	/** (a) Claim this profile: email field and a mocked magic-link step. No email is sent. */
	import { tick, untrack } from 'svelte';
	import { requestMagicLink, verifyMagicLink, type ClaimState } from './data.js';
	import { isValidEmail } from './logic.js';

	let {
		charityId,
		charityName,
		claim = $bindable()
	}: { charityId: string; charityName: string; claim: ClaimState } = $props();

	const uid = $props.id();
	let email = $state(untrack(() => claim.email));
	let error = $state('');
	let busy = $state(false);
	let statusEl: HTMLElement | null = $state(null);
	let emailEl: HTMLInputElement | null = $state(null);

	const time = (iso: string | null) =>
		iso ? new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' }) : '';

	async function focusStatus() {
		await tick();
		statusEl?.focus();
	}

	async function sendLink(event: SubmitEvent) {
		event.preventDefault();
		if (!isValidEmail(email)) {
			error = 'Enter an email address like name@example.org.';
			emailEl?.focus();
			return;
		}
		error = '';
		busy = true;
		try {
			const request = await requestMagicLink(charityId, email);
			claim = {
				email: request.email,
				status: 'link_requested',
				requested_at: request.requested_at,
				verified_at: null
			};
			await focusStatus();
		} catch (e) {
			error = e instanceof Error ? e.message : 'Could not prepare the sign-in link.';
		} finally {
			busy = false;
		}
	}

	async function openLink() {
		busy = true;
		try {
			const session = await verifyMagicLink({ charity_id: charityId, email: claim.email });
			claim = { ...claim, status: 'verified', verified_at: session.verified_at };
			await focusStatus();
		} finally {
			busy = false;
		}
	}

	async function startAgain() {
		email = claim.email;
		claim = { email: claim.email, status: 'unclaimed', requested_at: null, verified_at: null };
		await tick();
		emailEl?.focus();
	}
</script>

{#if claim.status === 'unclaimed'}
	<form class="claim-form" onsubmit={sendLink} novalidate>
		<label class="field" for="{uid}-email">Work email address</label>
		<p class="hint" id="{uid}-email-hint">
			We will email a one-time sign-in link to this address, so there is no password to remember.
			Use an address that {charityName} controls.
		</p>
		<div class="row">
			<input
				bind:this={emailEl}
				bind:value={email}
				id="{uid}-email"
				type="email"
				autocomplete="email"
				inputmode="email"
				spellcheck="false"
				aria-describedby="{uid}-email-hint{error ? ` ${uid}-email-error` : ''}"
				aria-invalid={error ? 'true' : undefined}
			/>
			<button type="submit" disabled={busy}>Send sign-in link</button>
		</div>
		{#if error}<p class="error" id="{uid}-email-error">{error}</p>{/if}
	</form>
{:else}
	<div
		class="claim-status"
		class:verified={claim.status === 'verified'}
		tabindex="-1"
		bind:this={statusEl}
	>
		{#if claim.status === 'link_requested'}
			<p class="state">
				<span class="tag warn">Preview</span> Sign-in link prepared for
				<strong>{claim.email}</strong>
			</p>
			<p>
				No email was sent. When this goes live, the app will send a one-time link through its
				existing email binding, valid for 15 minutes. Opening it proves you control this address.
			</p>
			<div class="row">
				<button type="button" class="secondary" onclick={openLink} disabled={busy}>
					Open the link (simulated)
				</button>
				<button type="button" class="ghost" onclick={startAgain}>Use a different email</button>
			</div>
		{:else}
			<p class="state">
				<span class="tag accent">Claimed in preview</span> Signed in as
				<strong>{claim.email}</strong>
				{#if claim.verified_at}<span class="muted">at {time(claim.verified_at)}</span>{/if}
			</p>
			<p>
				When this goes live, every change below will be recorded with who made it and when, and
				shown to others as self-declared information.
			</p>
			<div class="row">
				<button type="button" class="ghost" onclick={startAgain}>Undo the claim</button>
			</div>
		{/if}
	</div>
{/if}

<style>
	.claim-form {
		display: grid;
		gap: 0.35rem;
		margin: 0;
	}
	.row {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		align-items: center;
	}
	.row input {
		flex: 1 1 16rem;
		width: auto;
	}
	.hint {
		margin: 0;
		color: var(--mute);
		font-size: 0.82rem;
	}
	.error {
		margin: 0;
		font-size: 0.85rem;
	}
	.claim-status {
		display: grid;
		gap: 0.5rem;
		padding: 0.75rem 0.85rem;
		border: 1px dashed #fed7aa;
		border-radius: var(--radius);
		background: var(--focus-soft);
		font-size: 0.88rem;
	}
	.claim-status.verified {
		border-style: solid;
		border-color: #99f6e4;
		background: #f0fdfa;
	}
	.claim-status p {
		margin: 0;
	}
	.claim-status:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
	.state {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
		align-items: center;
	}
</style>
