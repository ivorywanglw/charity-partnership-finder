<script lang="ts">
	/** One suggested charity: reason chips with raw values, evidence and sources, plus actions. */
	import { page } from '$app/state';
	import IllustrativeBadge from '#lib/place/ui/IllustrativeBadge.svelte';
	import { REASON_META, STATUS_LABEL, formatRawValue, type ReasonKind, type Suggestion } from './logic.js';
	import { shortlist } from './shortlist.svelte.js';
	import { fundingTogetherHref, leadApplicants, type LeadApplicant } from './funding-together.svelte.js';

	let {
		suggestion,
		kind,
		focus,
		boroughName,
		purpose,
		mapped,
		onShowOnMap
	}: {
		suggestion: Suggestion;
		kind: ReasonKind;
		focus: { id: string; name: string };
		boroughName: string;
		purpose: string;
		mapped: boolean;
		onShowOnMap: (s: Suggestion, kind: ReasonKind) => void;
	} = $props();

	const c = $derived(suggestion.charity);
	const onList = $derived(shortlist.has(c.id));
	const lead = $derived(leadApplicants.get(focus.id, c.id));
	const fundingHref = $derived(
		fundingTogetherHref(focus, c, lead, {
			purpose: [purpose, c.activityLabel].filter(Boolean).join(' + '),
			area: boroughName,
			returnTo: `${page.url.pathname}${page.url.search}`
		})
	);
	const external = (url: string) => url.startsWith('http');

	function toggleShortlist() {
		shortlist.toggle({
			id: c.id,
			name: c.name,
			number: c.number,
			focusId: focus.id,
			reason: kind,
			illustrative: suggestion.illustrative
		});
	}
</script>

<article class="card" class:mapped>
	<header>
		<div>
			<h4>{c.name}</h4>
			<p class="meta">
				{c.number} · {c.activityLabel} · works in {c.boroughs.join(', ')}
				{#if c.national}· <span class="national">National charity</span>{/if}
			</p>
		</div>
		{#if suggestion.illustrative}<IllustrativeBadge compact />{/if}
	</header>

	<ul class="reasons">
		{#each suggestion.reasons as r (r.kind)}
			<li class:primary={r.kind === kind}>
				<div class="chip-row">
					<span class="chip {r.status}" title="{STATUS_LABEL[r.status]} relationship">
						<span class="status">{STATUS_LABEL[r.status]}</span>
						{REASON_META[r.kind].title}
					</span>
					<a
						class="source"
						href={r.sourceUrl}
						target={external(r.sourceUrl) ? '_blank' : undefined}
						rel={external(r.sourceUrl) ? 'noopener noreferrer' : undefined}>{r.sourceLabel}</a
					>
				</div>
				<p class="raw">
					{r.rawValueLabel}: <strong>{formatRawValue(r)}</strong>
					{#if r.confidence !== undefined}· match confidence {r.confidence.toFixed(2)}{/if}
				</p>
				<p class="evidence">{r.evidence}</p>
			</li>
		{/each}
	</ul>

	{#if suggestion.warmRoute}
		{@const w = suggestion.warmRoute}
		<div class="chip-row warm">
			<span class="chip {w.status}" title="Documented grant relationship">
				<span class="status">{STATUS_LABEL[w.status]}</span>
				Warm route: {w.scope === 'both' ? 'funded both of you' : 'funded one of you'}
			</span>
			<span class="warm-note">{w.note}</span>
			<a class="source" href={w.sourceUrl} target="_blank" rel="noopener noreferrer">{w.sourceLabel}</a>
			{#if suggestion.illustrative}<IllustrativeBadge compact />{/if}
		</div>
	{/if}

	<div class="actions">
		<button type="button" class="btn" aria-pressed={onList} onclick={toggleShortlist}>
			{onList ? 'On shortlist' : 'Add to shortlist'}
		</button>
		<button type="button" class="btn" aria-pressed={mapped} onclick={() => onShowOnMap(suggestion, kind)}>
			{mapped ? 'Shown on map' : 'Show on map'}
		</button>
		<span class="funding">
			<a class="btn" href={fundingHref}>Funding together</a>
			<label>
				Lead applicant
				<select
					value={lead}
					onchange={(e) => leadApplicants.set(focus.id, c.id, e.currentTarget.value as LeadApplicant)}
				>
					<option value="focus">{focus.name}</option>
					<option value="partner">{c.name}</option>
				</select>
			</label>
		</span>
	</div>
</article>

<style>
	.card {
		border: 1px solid var(--line, #d5e5e1);
		border-radius: var(--radius, 0.5rem);
		background: var(--surface-strong, #fff);
		padding: 0.7rem 0.8rem;
		display: grid;
		gap: 0.5rem;
	}
	.card.mapped {
		border-color: var(--accent, #0f766e);
		box-shadow: 0 0 0 1px var(--accent, #0f766e) inset;
	}
	header {
		display: flex;
		justify-content: space-between;
		gap: 0.5rem;
		align-items: flex-start;
	}
	h4 {
		margin: 0;
		font-size: 0.95rem;
	}
	.meta {
		margin: 0.1rem 0 0;
		font-size: 0.78rem;
		color: var(--mute, #5b736e);
	}
	.national {
		font-weight: 600;
	}
	.reasons {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: 0.45rem;
	}
	.reasons li:not(.primary) {
		opacity: 0.85;
	}
	.chip-row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.4rem;
	}
	.chip {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		padding: 0.1rem 0.5rem;
		border-radius: 999px;
		font-size: 0.75rem;
		font-weight: 600;
		border: 1px solid;
	}
	.chip .status {
		font-size: 0.66rem;
		text-transform: uppercase;
		letter-spacing: 0.04em;
		opacity: 0.85;
	}
	.chip.documented {
		color: #115e59;
		background: #e6f6f2;
		border-color: #99d6c9;
	}
	.chip.calculated {
		color: #2f5577;
		background: #eaf2fa;
		border-color: #b3cbe3;
	}
	.chip.inferred {
		color: #92400e;
		background: #fffbeb;
		border-color: #e3b679;
		border-style: dashed;
	}
	.source {
		font-size: 0.74rem;
	}
	.raw,
	.evidence {
		margin: 0.15rem 0 0;
		font-size: 0.8rem;
		color: var(--ink-soft, #2f4f4a);
	}
	.evidence {
		color: var(--mute, #5b736e);
	}
	.warm-note {
		font-size: 0.78rem;
		color: var(--ink-soft, #2f4f4a);
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
		align-items: center;
	}
	.btn {
		font: inherit;
		font-size: 0.78rem;
		padding: 0.25rem 0.6rem;
		border: 1px solid var(--line-strong, #b8d0ca);
		border-radius: var(--radius, 0.5rem);
		background: var(--surface, #f4fbf8);
		color: var(--accent-ink, #115e59);
		cursor: pointer;
		text-decoration: none;
	}
	.btn:hover {
		border-color: var(--accent, #0f766e);
	}
	.btn[aria-pressed='true'] {
		background: var(--accent-soft, #ccfbf1);
	}
	.funding {
		display: inline-flex;
		flex-wrap: wrap;
		gap: 0.4rem;
		align-items: center;
	}
	.funding label {
		font-size: 0.74rem;
		color: var(--mute, #5b736e);
		display: inline-flex;
		gap: 0.3rem;
		align-items: center;
	}
	.funding select {
		font: inherit;
		font-size: 0.74rem;
		max-width: 12rem;
	}
</style>
