<script lang="ts">
	import type { PlannerData } from '../funding/planner.ts';
	import { fundingTogether, warmRoutes, type PairMember } from './funding.ts';

	let {
		data,
		partners,
		onPickPartners
	}: {
		data: PlannerData;
		partners: PairMember[];
		onPickPartners: () => void;
	} = $props();

	const you = $derived<PairMember>({
		name: data.context.name || 'Your charity',
		purpose: data.context.purpose,
		income: data.context.annualIncome
	});
	let partnerName = $state('');
	let youLead = $state(true);
	let showAll = $state(false);
	const partner = $derived(partners.find((p) => p.name === partnerName) ?? partners[0]);
	const lead = $derived(youLead ? you : partner);
	const other = $derived(youLead ? partner : you);
	const result = $derived(
		partner ? fundingTogether(data.programmes, lead, other, new Date(data.now)) : null
	);
	const warm = $derived(
		partner ? warmRoutes(data.history?.funders ?? [], [you, partner]) : []
	);
	const funderName = (id: string) =>
		data.programmes.find((p) => p.funderId === id)?.funderName ?? id;
	const mark = { pass: '✓', fail: '✕', unknown: '?' } as const;
	const lvl = (v: number) => (v === 1 ? 'Strong' : v === 0.5 ? 'Partial' : 'None');
</script>

<section class="together" aria-labelledby="together-title">
	<header>
		<h2 id="together-title">Funding together</h2>
		<p class="muted">
			Programmes the two of you could apply for as a partnership. Any failed check rules a
			programme out; question marks are things to confirm with the funder.
		</p>
	</header>

	{#if !partners.length}
		<p class="empty-note">
			Shortlist a partner in Collaborate first.
			<button type="button" class="linkish" onclick={onPickPartners}>Go to peers</button>
		</p>
	{:else if partner}
		<div class="pair">
			<label class="field"
				>Partner
				<select bind:value={partnerName}>
					{#each partners as p}<option value={p.name}>{p.name}</option>{/each}
				</select>
			</label>
			<fieldset class="lead">
				<legend>Lead applicant</legend>
				<label><input type="radio" bind:group={youLead} value={true} /> {you.name}</label>
				<label><input type="radio" bind:group={youLead} value={false} /> {partner.name}</label>
			</fieldset>
		</div>

		{#if warm.length}
			<ul class="warm">
				{#each warm as w}
					<li>
						<strong>{funderName(w.funderId)}</strong> has funded {w.funded.join(' and ')}
						<span class="muted">· {w.funded.length > 1 ? 'funded both of you' : 'a warm route'} · name match from grant records</span>
					</li>
				{/each}
			</ul>
		{/if}

		{#if result}
			{#if !result.eligible.length}
				<p class="empty-note">No reviewed programme passes the checks for this pair.</p>
			{/if}
			<ul class="progs">
				{#each showAll ? result.eligible : result.eligible.slice(0, 5) as r}
					<li class="prog">
						<div class="prog-head">
							<div>
								<a href={r.programme.sourceUrl} target="_blank" rel="noreferrer"
									>{r.programme.title}</a
								>
								<p class="muted">{r.programme.funderName ?? r.programme.funderId} · {r.programme.amount}</p>
							</div>
							<div class="align">
								<strong>{r.align.total}<small>/100</small></strong>
								<span class="muted">alignment</span>
							</div>
						</div>
						<ul class="gate">
							{#each r.gate as g}
								<li class={g.status} title={g.detail}>
									<span aria-hidden="true">{mark[g.status]}</span>
									{g.label}<span class="sr-only">: {g.status}. {g.detail}</span>
								</li>
							{/each}
						</ul>
						<ul class="parts">
							{#each r.align.parts as part}
								<li>
									<span>{part.label} <small class="muted">{Math.round(part.weight * 100)}%</small></span>
									<span class="lvl" data-v={part.value}>{lvl(part.value)}</span>
									<span class="muted">{part.detail}</span>
								</li>
							{/each}
						</ul>
					</li>
				{/each}
			</ul>
			{#if result.eligible.length > 5}
				<button type="button" class="linkish" onclick={() => (showAll = !showAll)}
					>{showAll ? 'Show top 5' : `Show all ${result.eligible.length}`}</button
				>
			{/if}
			{#if result.excluded.length}
				<details class="excluded">
					<summary>{result.excluded.length} programme{result.excluded.length === 1 ? '' : 's'} ruled out</summary>
					<ul>
						{#each result.excluded as r}
							<li>
								{r.programme.title}:
								{r.gate.filter((g) => g.status === 'fail').map((g) => g.detail).join(' ')}
							</li>
						{/each}
					</ul>
				</details>
			{/if}
			<p class="muted note">
				Rule-based alignment, separate from the partnership score. It is not a prediction of
				success, and nothing is sent to funders or partners.
			</p>
		{/if}
	{/if}
</section>

<style>
	.together {
		display: grid;
		gap: 0.85rem;
		margin-bottom: 1.25rem;
		padding: 1.1rem 1.2rem;
		border: 1px solid var(--line);
		border-left: 3px solid var(--fit-location, #b45309);
		border-radius: var(--radius-lg);
		background: var(--surface);
	}
	h2 {
		margin: 0 0 0.25rem;
		font-size: 1.2rem;
	}
	header p {
		margin: 0;
		max-width: 70ch;
	}
	.pair {
		display: flex;
		flex-wrap: wrap;
		gap: 1rem;
		align-items: end;
	}
	.lead {
		border: 0;
		padding: 0;
		margin: 0;
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem 1rem;
		font-size: 0.9rem;
	}
	.lead legend {
		font-size: 0.8rem;
		color: var(--mute);
		margin-bottom: 0.25rem;
	}
	.warm,
	.progs,
	.gate,
	.parts {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.warm li {
		padding: 0.5rem 0.75rem;
		border-radius: var(--radius);
		background: var(--fit-location-soft, #fdf6ec);
		font-size: 0.9rem;
	}
	.progs {
		display: grid;
		gap: 0.6rem;
	}
	.prog {
		padding: 0.8rem 0.9rem;
		border: 1px solid var(--line);
		border-radius: var(--radius);
	}
	.prog-head {
		display: flex;
		justify-content: space-between;
		gap: 1rem;
	}
	.prog-head a {
		font-weight: 600;
		color: var(--ink);
	}
	.prog-head p {
		margin: 0.1rem 0 0;
		font-size: 0.85rem;
	}
	.align {
		text-align: right;
		display: grid;
		font-size: 0.75rem;
	}
	.align strong {
		font-size: 1.4rem;
		color: var(--fit-location, #b45309);
		font-variant-numeric: tabular-nums;
	}
	.align small {
		font-size: 0.75rem;
		color: var(--mute);
	}
	.gate {
		display: flex;
		flex-wrap: wrap;
		gap: 0.35rem;
		margin: 0.6rem 0;
	}
	.gate li {
		font-size: 0.78rem;
		padding: 0.15rem 0.5rem;
		border-radius: 999px;
		border: 1px solid var(--line);
	}
	.gate .pass {
		background: var(--accent-soft);
		color: var(--accent-ink);
		border-color: var(--accent-line);
	}
	.gate .unknown {
		background: var(--surface-2);
		color: var(--ink-soft);
	}
	.parts {
		display: grid;
		gap: 0.2rem;
		font-size: 0.82rem;
	}
	.parts li {
		display: grid;
		grid-template-columns: 9rem 4.5rem 1fr;
		gap: 0.5rem;
	}
	.lvl[data-v='1'] {
		color: var(--accent-ink);
		font-weight: 600;
	}
	.lvl[data-v='0.5'] {
		color: var(--ink-soft);
	}
	.lvl[data-v='0'] {
		color: var(--mute);
	}
	.excluded {
		font-size: 0.85rem;
		color: var(--ink-soft);
	}
	.note,
	.empty-note {
		margin: 0;
		font-size: 0.8rem;
	}
	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip: rect(0 0 0 0);
	}
	@media (max-width: 520px) {
		.parts li {
			grid-template-columns: 1fr auto;
		}
		.parts li > :last-child {
			grid-column: 1 / -1;
		}
	}
</style>
