<script lang="ts">
	import type { ProgrammeMatch } from './matching.ts';
	import type { LiveFundingLead } from './live.ts';
	let { match, source }: { match: ProgrammeMatch; source?: LiveFundingLead } = $props();
	const money = (n: number) =>
		new Intl.NumberFormat('en-GB', {
			style: 'currency',
			currency: 'GBP',
			maximumFractionDigits: 0
		}).format(n);
	let highlights = $derived(
		[
			...match.checks.filter((c) => c.status === 'fail'),
			...match.checks.filter(
				(c) => ['amount', 'expense', 'timing'].includes(c.key) && c.status !== 'fail'
			)
		].slice(0, 3)
	);
	let initials = $derived(
		(match.programme.funderName ?? 'Fund')
			.replace(/^The /, '')
			.split(' ')
			.slice(0, 2)
			.map((word) => word[0])
			.join('')
	);
	let review = $derived(
		new Date(`${match.programme.reviewedAt}T00:00:00Z`).toLocaleDateString('en-GB', {
			day: 'numeric',
			month: 'short',
			year: 'numeric',
			timeZone: 'UTC'
		})
	);
</script>

<article class="programme-card" class:blocked={match.category === 'not-fit'}>
	<div class="card-heading">
		<span class="funder-mark" aria-hidden="true">{initials}</span>
		<div class="identity">
			<p>{match.programme.funderName}</p>
			<h3>{match.programme.title}</h3>
		</div>
		<span
			class="fit-label"
			class:good={match.category === 'shortlist'}
			class:no={match.category === 'not-fit'}
		>
			{match.category === 'shortlist'
				? 'Worth exploring'
				: match.category === 'not-fit'
					? 'Doesn’t fit this request'
					: 'Check the details'}
		</span>
	</div>
	<div class="funding-amount">
		<strong>{match.programme.amount}</strong><span>
			Published funding range · {match.currentStatus === 'open'
				? 'open at last review'
				: match.currentStatus === 'needs-review'
					? 'status needs a fresh check'
					: match.currentStatus}
		</span>
	</div>
	{#if match.purpose.terms.length}
		<div class="purpose-overlap">
			<strong>Purpose overlap</strong>
			<p>{match.purpose.terms.join(' · ')}</p>
			<small>
				Shared words or related terms in the programme description. Check the full remit.
			</small>
		</div>
	{/if}
	<div class="check-highlights">
		{#each highlights as check}<div
				class="check"
				class:pass={check.status === 'pass'}
				class:fail={check.status === 'fail'}
			>
				<span
					class="check-icon"
					aria-label={check.status === 'pass'
						? 'Matches'
						: check.status === 'fail'
							? 'Does not match'
							: 'Needs checking'}
				>
					{check.status === 'pass' ? '✓' : check.status === 'fail' ? '×' : '?'}
				</span>
				<div>
					<strong>{check.label}</strong>
					<p>{check.detail}</p>
				</div>
			</div>{/each}
	</div>
	{#if match.peer?.peerCount}
		<details class="evidence">
			<summary>
				<span class="connection-icon" aria-hidden="true">↗</span> Supported {match.peer.peerCount} of
				your peers <span>See evidence</span>
			</summary>
			<ul>
				{#each match.peer.evidence as award}<li>
						<strong>{award.recipient_name}</strong><span>
							{money(award.amount)} · {award.award_date} ·
							<a href={award.source_url} target="_blank" rel="noreferrer">Grant record ↗</a>
						</span>
					</li>{/each}
			</ul>
			<p class="evidence-note">
				One latest recorded award per peer. A past award does not establish eligibility for this
				programme.
			</p>
		</details>
	{/if}
	<details class="all-checks">
		<summary>
			All checks &amp; what to confirm <span>
				{match.passed} matched · {match.unknown} to check
			</span>
		</summary>
		<div class="check-list">
			{#each match.checks as check}<div
					class="check"
					class:pass={check.status === 'pass'}
					class:fail={check.status === 'fail'}
				>
					<span class="check-icon" aria-hidden="true">
						{check.status === 'pass' ? '✓' : check.status === 'fail' ? '×' : '?'}
					</span>
					<div>
						<strong>{check.label}</strong>
						<p>{check.detail}</p>
					</div>
				</div>{/each}
		</div>
	</details>
	<div class="card-footer">
		<span>
			Conditions reviewed {review}{#if source?.pageReadAt}
				· Source also retrieved {new Date(source.pageReadAt).toLocaleDateString('en-GB')}{/if}
		</span><a href={match.programme.sourceUrl} target="_blank" rel="noreferrer">
			Open official guidance <span aria-hidden="true">↗</span>
		</a>
	</div>
</article>

<style>
	.purpose-overlap {
		border-left: 2px solid #adc19e;
		padding: 4px 12px;
		margin-bottom: 20px;
		color: #526448;
	}
	.purpose-overlap strong {
		font-size: 11px;
	}
	.purpose-overlap p {
		font-size: 12px;
		margin: 5px 0;
	}
	.purpose-overlap small {
		font-size: 10px;
		line-height: 1.6;
		display: block;
	}
	.programme-card {
		background: #fff;
		border: 1px solid #dbe4dc;
		border-radius: 20px;
		padding: 25px;
		box-shadow: 0 5px 24px #1c402407;
		min-width: 0;
		overflow-wrap: anywhere;
	}
	.programme-card.blocked {
		background: #fffdfb;
		border-color: #e9dace;
	}
	.card-heading {
		display: flex;
		align-items: flex-start;
		gap: 13px;
	}
	.funder-mark {
		display: grid;
		place-items: center;
		flex: 0 0 42px;
		height: 42px;
		border: 1px solid #dce5dc;
		background: #f2f6ef;
		border-radius: 12px;
		font-size: 12px;
		font-weight: 700;
		color: #49603a;
	}
	.identity {
		flex: 1;
		min-width: 0;
	}
	.identity p {
		margin: 0 0 5px;
		color: var(--mute);
		font-size: 11px;
		letter-spacing: 0.06em;
		text-transform: uppercase;
		font-weight: 700;
	}
	.identity h3 {
		font-size: 1.3rem;
		line-height: 1.2;
		letter-spacing: -0.02em;
	}
	.fit-label {
		max-width: 125px;
		flex-shrink: 0;
		padding: 6px 9px;
		border-radius: 6px;
		background: #faf1da;
		color: #735a20;
		font-size: 10px;
		font-weight: 700;
		line-height: 1.4;
		text-align: center;
	}
	.fit-label.good {
		color: #27613f;
		background: #eaf4e8;
	}
	.fit-label.no {
		color: #8f4327;
		background: #faece2;
	}
	.funding-amount {
		display: grid;
		gap: 4px;
		margin: 22px 0;
	}
	.funding-amount strong {
		font-family: 'Newsreader', Georgia, serif;
		font-size: clamp(1.15rem, 2vw, 1.65rem);
		line-height: 1.25;
	}
	.funding-amount > span {
		font-size: 11px;
		color: var(--mute);
	}
	.check-highlights {
		display: grid;
		gap: 12px;
	}
	.check {
		display: flex;
		align-items: flex-start;
		gap: 10px;
	}
	.check-icon {
		flex: 0 0 20px;
		height: 20px;
		border-radius: 50%;
		display: grid;
		place-items: center;
		font-size: 12px;
		background: #faf1da;
		color: #806325;
		font-weight: 700;
		margin-top: 1px;
	}
	.pass .check-icon {
		color: #27613f;
		background: #edf5e8;
	}
	.fail .check-icon {
		background: #fae9df;
		color: #a14726;
		font-size: 16px;
	}
	.check strong {
		font-size: 12px;
		font-weight: 700;
	}
	.check p {
		font-size: 12px;
		line-height: 1.55;
		color: var(--mute);
		margin: 2px 0 0;
	}
	.fail p {
		color: #8a4329;
	}
	.evidence {
		margin-top: 20px;
		background: #f1f6ee;
		border-radius: 9px;
		padding: 12px;
		font-size: 12px;
	}
	.evidence summary {
		font-weight: 600;
		cursor: pointer;
	}
	.evidence summary > span:last-child {
		float: right;
		font-size: 10px;
		color: var(--mute);
		padding-top: 3px;
	}
	.connection-icon {
		margin-right: 5px;
	}
	.evidence ul {
		list-style: none;
		padding: 0;
		display: grid;
		gap: 12px;
		margin: 17px 0 8px;
	}
	.evidence li {
		display: grid;
		gap: 3px;
	}
	.evidence li strong {
		font-size: 11px;
	}
	.evidence li span {
		font-size: 11px;
		color: var(--mute);
	}
	.evidence-note {
		font-size: 10px;
		line-height: 1.5;
		color: var(--mute);
		margin: 12px 0 0;
	}
	.all-checks {
		margin: 17px 0 0;
		font-size: 12px;
	}
	.all-checks summary {
		cursor: pointer;
		line-height: 1.7;
	}
	.all-checks summary > span {
		float: right;
		color: var(--mute);
		font-size: 10px;
	}
	.check-list {
		display: grid;
		gap: 12px;
		margin-top: 15px;
	}
	.card-footer {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		border-top: 1px solid #e8ede6;
		margin-top: 20px;
		padding-top: 15px;
	}
	.card-footer > span {
		font-size: 10px;
		color: var(--mute);
	}
	.card-footer a {
		font-size: 12px;
		font-weight: 700;
		text-decoration: none;
	}
	.card-footer a > span {
		margin-left: 8px;
	}
	@media (max-width: 600px) {
		.programme-card {
			padding: 19px;
		}
		.card-heading {
			flex-wrap: wrap;
		}
		.identity {
			flex-basis: calc(100% - 56px);
		}
		.fit-label {
			margin-left: 55px;
			max-width: none;
		}
		.card-footer {
			align-items: flex-start;
			flex-direction: column;
		}
		.all-checks summary > span,
		.evidence summary > span:last-child {
			float: none;
			display: block;
			margin-left: 16px;
		}
	}
</style>
