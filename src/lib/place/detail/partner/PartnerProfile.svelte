<script lang="ts">
	/**
	 * Partnership profile (later-phase preview). First-party data a charity would declare about
	 * itself. Drafts live in this browser's localStorage, keyed by charity id; nothing is sent.
	 */
	import { tick } from 'svelte';
	import { ILLUSTRATIVE } from '#lib/place/fake.js';
	import type { CharityRef } from '#lib/place/types.js';
	import IllustrativeBadge from '#lib/place/ui/IllustrativeBadge.svelte';
	import ProvenanceNote from '#lib/place/ui/ProvenanceNote.svelte';
	import AreaPicker from './AreaPicker.svelte';
	import ClaimProfile from './ClaimProfile.svelte';
	import RelationshipReview from './RelationshipReview.svelte';
	import TagListField from './TagListField.svelte';
	import {
		INTEREST_TAGS,
		RESOURCE_TAGS,
		getDeclaredOperatingAreas,
		getInferredRelationships,
		type DeclaredAreas,
		type InferredRelationship,
		type PartnerProfileDraft
	} from './data.js';
	import {
		browserStorage,
		clearDraft,
		emptyDraft,
		fingerprint,
		loadDraft,
		saveDraft
	} from './logic.js';

	let { charity }: { charity: CharityRef } = $props();

	const uid = $props.id();
	let draft = $state<PartnerProfileDraft | null>(null);
	let declared = $state<DeclaredAreas | null>(null);
	let edges = $state<InferredRelationship[]>([]);
	let loadError = $state('');
	let storageOk = $state(true);
	let restored = $state(false);
	let savedAt = $state<string | null>(null);
	let confirmingDiscard = $state(false);
	/** Bumped on discard so child components drop their local field state too. */
	let generation = $state(0);
	let statusEl: HTMLElement | null = $state(null);
	let keepEl: HTMLButtonElement | null = $state(null);
	/** Fingerprint of what is in storage, so unchanged drafts are not written again. */
	let lastSaved = '';

	// Load the register's areas, the illustrative edges and any saved draft whenever the charity changes.
	$effect(() => {
		const current = charity;
		let cancelled = false;
		loadError = '';
		Promise.all([getDeclaredOperatingAreas(current), getInferredRelationships(current)])
			.then(([areas, rels]) => {
				if (cancelled) return;
				const loaded = loadDraft(browserStorage(), current.id);
				const next = loaded.draft ?? emptyDraft(current.id, areas.codes);
				declared = areas;
				edges = rels;
				storageOk = loaded.available;
				restored = loaded.draft !== null;
				savedAt = loaded.draft?.updated_at ?? null;
				confirmingDiscard = false;
				lastSaved = fingerprint(next);
				draft = next;
			})
			.catch(() => {
				if (!cancelled) loadError = 'Could not load the preview for this charity.';
			});
		return () => {
			cancelled = true;
		};
	});

	// Save the draft in this browser whenever it changes.
	$effect(() => {
		if (!draft) return;
		const current = fingerprint(draft);
		if (current === lastSaved) return;
		lastSaved = current;
		const at = saveDraft(browserStorage(), $state.snapshot(draft) as PartnerProfileDraft);
		storageOk = at !== null;
		if (at) savedAt = at;
	});

	/** One entry per source (ProvenanceNote keys by source_id). */
	const edgeSources = $derived.by(() => {
		const bySource = new Map(edges.map((e) => [e.provenance.source_id, e.provenance]));
		return bySource.size ? [...bySource.values()] : ILLUSTRATIVE;
	});

	const clock = (iso: string) =>
		new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
	const day = (iso: string) =>
		new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

	const saveText = $derived(
		!storageOk
			? 'This browser is blocking storage, so changes will be lost when you leave the page.'
			: savedAt
				? `${restored ? 'Draft restored from this browser. ' : ''}Last saved in this browser on ${day(savedAt)} at ${clock(savedAt)}.`
				: 'No changes yet. Changes are saved in this browser as you go.'
	);

	async function askDiscard() {
		confirmingDiscard = true;
		await tick();
		keepEl?.focus();
	}

	async function discard() {
		if (!draft || !declared) return;
		clearDraft(browserStorage(), draft.charity_id);
		const next = emptyDraft(draft.charity_id, declared.codes);
		lastSaved = fingerprint(next);
		draft = next;
		savedAt = null;
		restored = false;
		confirmingDiscard = false;
		generation++;
		await tick();
		statusEl?.focus();
	}
</script>

<section class="partner" aria-labelledby="{uid}-title">
	<header class="banner">
		<div class="banner-top">
			<p class="kicker">Later phase · preview</p>
			<IllustrativeBadge />
		</div>
		<h3 id="{uid}-title">Partnership profile for {charity.name}</h3>
		<p class="preview-line">
			<strong>Preview: nothing is saved to the server.</strong> Your draft stays in this browser only,
			kept separately for each charity.
		</p>
		<p class="muted">
			When this goes live, a charity will be able to add what public registers miss. Anything
			entered here would be shown to others as self-declared, kept apart from register and
			statistical data.
		</p>
		<div class="save-row">
			<p class="save" role="status" tabindex="-1" bind:this={statusEl}>{saveText}</p>
			{#if confirmingDiscard}
				<div class="confirm" role="group" aria-labelledby="{uid}-confirm">
					<span id="{uid}-confirm">
						Discard every change for this charity? This cannot be undone.
					</span>
					<button type="button" class="secondary danger" onclick={discard}>Discard draft</button>
					<button
						type="button"
						class="ghost"
						bind:this={keepEl}
						onclick={() => (confirmingDiscard = false)}
					>
						Keep editing
					</button>
				</div>
			{:else}
				<button type="button" class="ghost" onclick={askDiscard} disabled={!draft || !savedAt}>
					Discard draft
				</button>
			{/if}
		</div>
	</header>

	{#if loadError}
		<p class="error" role="alert">{loadError}</p>
	{:else if !draft || !declared}
		<p class="muted">Loading the preview…</p>
	{:else}
		{#key `${draft.charity_id}:${generation}`}
			<div class="blocks">
				<section class="block" aria-labelledby="{uid}-h-claim">
					<h4 id="{uid}-h-claim">Claim this profile</h4>
					<ClaimProfile
						charityId={draft.charity_id}
						charityName={charity.name}
						bind:claim={draft.claim}
					/>
				</section>

				<section class="block" aria-labelledby="{uid}-h-areas">
					<div class="block-head">
						<h4 id="{uid}-h-areas">Where you work</h4>
						{#if declared.illustrative}<IllustrativeBadge compact />{/if}
					</div>
					<AreaPicker bind:value={draft.operating_areas} declared={declared.codes} />
					<ProvenanceNote provenance={declared.provenance} />
				</section>

				<section class="block" aria-labelledby="{uid}-h-resources">
					<h4 id="{uid}-h-resources">Resources</h4>
					<TagListField
						bind:value={draft.resources_offered}
						vocabulary={RESOURCE_TAGS}
						legend="Resources you can offer"
						hint="Things another organisation could use, borrow or share with you."
						notesLabel="Details (optional)"
						notesPlaceholder="For example: hall free on weekday mornings, seats 40"
					/>
					<TagListField
						bind:value={draft.resources_needed}
						vocabulary={RESOURCE_TAGS}
						legend="Resources you need"
						hint="Things that would help you work better with partners."
						notesLabel="Details (optional)"
						notesPlaceholder="For example: a Portuguese-speaking volunteer for Saturday sessions"
					/>
				</section>

				<section class="block" aria-labelledby="{uid}-h-interests">
					<h4 id="{uid}-h-interests">Partnership interests</h4>
					<TagListField
						bind:value={draft.partnership_interests}
						vocabulary={INTEREST_TAGS}
						legend="Kinds of partnership you are open to"
						notesLabel="Partnership interests and plans to work in new areas (optional)"
						notesPlaceholder="For example: looking for a delivery partner in Newham during 2027"
					/>
				</section>

				<section class="block" aria-labelledby="{uid}-h-network">
					<div class="block-head">
						<h4 id="{uid}-h-network">Review inferred relationships</h4>
						<IllustrativeBadge compact />
					</div>
					<RelationshipReview {edges} bind:value={draft.relationship_reviews} />
					<ProvenanceNote provenance={edgeSources} />
				</section>

				<section class="block" aria-labelledby="{uid}-h-intro">
					<h4 id="{uid}-h-intro">Introductions</h4>
					<label class="switch">
						<input
							type="checkbox"
							role="switch"
							bind:checked={draft.introductions.consent}
							aria-describedby="{uid}-intro-hint {uid}-intro-state"
						/>
						<span>Accept introduction requests from other organisations</span>
					</label>
					<p class="hint" id="{uid}-intro-hint">
						Off unless you turn it on. When on, another organisation can ask for an introduction
						through Steward Kit. You see each request first and decide whether to reply, and your
						email address is not shown to them. Introductions are always started by a person, never
						sent automatically.
					</p>
					<p
						class="intro-state"
						id="{uid}-intro-state"
						class:on={draft.introductions.consent}
						aria-live="polite"
					>
						{draft.introductions.consent
							? 'On: you would receive introduction requests.'
							: 'Off: no introduction requests.'}
					</p>
				</section>
			</div>
		{/key}
	{/if}
</section>

<style>
	.partner {
		display: grid;
		gap: 0.85rem;
	}
	.banner {
		display: grid;
		gap: 0.45rem;
		padding: 0.9rem 1rem;
		border: 1px dashed #fdba74;
		border-radius: var(--radius-lg);
		background: linear-gradient(180deg, #fffdf8 0%, var(--focus-soft) 100%);
	}
	.banner p {
		margin: 0;
	}
	.banner-top {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		align-items: center;
		justify-content: space-between;
	}
	.kicker {
		font-size: 0.68rem;
		font-weight: 700;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: #9a3412;
	}
	h3 {
		font-size: 1.2rem;
	}
	h4 {
		margin: 0;
		font-family: 'Newsreader', Georgia, serif;
		font-size: 1.05rem;
		font-weight: 600;
		letter-spacing: -0.01em;
		color: var(--ink);
	}
	.preview-line {
		font-size: 0.92rem;
		color: var(--ink-soft);
	}
	.save-row {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		align-items: center;
		justify-content: space-between;
	}
	.save {
		font-size: 0.8rem;
		color: var(--mute);
	}
	.save:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
	.confirm {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
		align-items: center;
		font-size: 0.85rem;
	}
	.confirm span {
		flex-basis: 100%;
		font-weight: 600;
	}
	button.danger {
		color: var(--danger);
		border-color: #fca5a5;
	}
	button.danger:hover:not(:disabled) {
		background: #fef2f2;
		border-color: #f87171;
		color: #991b1b;
	}
	.blocks {
		display: grid;
		gap: 0.75rem;
	}
	.block {
		display: grid;
		gap: 0.6rem;
		padding: 0.9rem;
		border: 1px solid var(--line);
		border-radius: var(--radius);
		background: linear-gradient(180deg, #ffffff 0%, #f0faf6 100%);
	}
	.block-head {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		align-items: center;
	}
	.hint,
	.intro-state {
		margin: 0;
		font-size: 0.82rem;
		color: var(--mute);
	}
	.intro-state {
		font-weight: 600;
		color: var(--ink-soft);
	}
	.intro-state.on {
		color: var(--accent-ink);
	}
	.switch {
		display: inline-flex;
		align-items: center;
		gap: 0.6rem;
		font-size: 0.92rem;
		font-weight: 600;
		cursor: pointer;
		width: fit-content;
	}
	.switch input[type='checkbox'] {
		appearance: none;
		position: relative;
		flex: none;
		width: 2.4rem;
		height: 1.35rem;
		margin: 0;
		border: 1px solid var(--line-strong);
		border-radius: 999px;
		background: #e2e8f0;
		cursor: pointer;
		transition: background 140ms var(--ease);
	}
	.switch input[type='checkbox']::before {
		content: '';
		position: absolute;
		top: 0.12rem;
		left: 0.14rem;
		width: 1rem;
		height: 1rem;
		border-radius: 50%;
		background: #fff;
		box-shadow: 0 1px 2px rgba(15, 47, 44, 0.25);
		transition: transform 160ms var(--ease);
	}
	.switch input[type='checkbox']:checked {
		background: var(--accent);
		border-color: var(--accent);
	}
	.switch input[type='checkbox']:checked::before {
		transform: translateX(1.02rem);
	}
	.error {
		margin: 0;
	}
	@media (forced-colors: active) {
		.switch input[type='checkbox'] {
			border-color: CanvasText;
		}
		.switch input[type='checkbox']::before {
			background: CanvasText;
		}
	}
</style>
