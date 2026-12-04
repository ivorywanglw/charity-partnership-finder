<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import {
		countries,
		expenses,
		focuses,
		type Country,
		type Expense,
		type Focus
	} from './programme-conditions.ts';
	import { matchProgrammes, type FundingProject, type PeerEvidence } from './matching.ts';
	import { opportunityStatus, type Opportunity } from './opportunities.ts';
	import type { FundingContext } from './handoff.ts';
	import ProgrammeCard from './ProgrammeCard.svelte';
	import LiveFundingSearch from './LiveFundingSearch.svelte';
	interface PlannerData {
		liveSearchAvailable: boolean;
		context: FundingContext;
		programmes: Opportunity[];
		now: string;
		suggestedStart: string;
		historyUnavailable: boolean;
		history: { observedThrough: string; matchedPeerIds: string[]; funders: PeerEvidence[] } | null;
	}
	let { data }: { data: PlannerData } = $props();
	const initial = untrack(() => data);
	let amount = $state<number | undefined>(initial.context.demo ? 8000 : undefined);
	let startDate = $state(initial.suggestedStart);
	let description = $state(initial.context.purpose);
	let focus = $state<Focus>(initial.context.demo ? 'sport' : 'other');
	let expense = $state<Expense>('activities');
	let country = $state<Country>('England');
	let area = $state(initial.context.demo ? 'London' : '');
	let resultView = $state<'live' | 'reviewed'>('live');
	let liveRequest = $state(0);
	let liveBusy = $state(false);
	let income = $state<number | undefined>(initial.context.annualIncome ?? undefined);
	let submitted = $state(initial.context.demo);
	let filter = $state<'leads' | 'shortlist' | 'check' | 'not-fit'>('leads');
	let limit = $state(5);
	let nowText = $state(initial.now);
	onMount(() => {
		const update = () => (nowText = new Date().toISOString());
		update();
		const timer = setInterval(update, 60_000);
		return () => clearInterval(timer);
	});
	let now = $derived(new Date(nowText));
	let project: FundingProject = $derived({
		amount: amount ?? 0,
		startDate,
		description,
		focus,
		expense,
		country,
		annualIncome: income ?? null
	});
	let assessment = $derived.by(() => {
		if (!submitted) return { matches: [], error: '' };
		try {
			return {
				matches: matchProgrammes(data.programmes, project, now, data.history?.funders ?? []),
				error: ''
			};
		} catch (error) {
			return { matches: [], error: (error as Error).message };
		}
	});
	let matches = $derived(assessment.matches);
	let shortlist = $derived(matches.filter((m) => m.category === 'shortlist'));
	let checks = $derived(matches.filter((m) => m.category === 'check'));
	let excluded = $derived(matches.filter((m) => m.category === 'not-fit'));
	let visible = $derived(
		matches.filter((m) => (filter === 'leads' ? m.category !== 'not-fit' : m.category === filter))
	);
	let open = $derived(data.programmes.filter((p) => opportunityStatus(p, now) === 'open'));
	let openFunders = $derived(new Set(open.map((p) => p.funderId)).size);
	function compare(event: SubmitEvent) {
		event.preventDefault();
		if ((event.submitter as HTMLButtonElement | null)?.value !== 'reviewed') {
			resultView = 'live';
			liveRequest += 1;
			return;
		}
		resultView = 'reviewed';
		submitted = true;
		filter = 'leads';
		limit = 5;
	}
	function switchFilter(value: typeof filter) {
		filter = value;
		limit = 5;
	}
</script>

<div class="funders-page">
	<header class="funders-hero">
		<div>
			<p class="eyebrow">
				<span class="tiny-star" aria-hidden="true">✳</span> A LITTLE CLARITY. MORE POSSIBILITY.
			</p>
			<h1>A clearer route to<br /><em>your next grant.</em></h1>
			<p class="hero-description">
				Find programmes that fit your plans. Understand the conditions, see the connections, and
				know what to check next.
			</p>
		</div>
		<div class="hero-aside">
			<span class="aside-label">BUILT ON EVIDENCE</span>
			<p>Your project. <br />The right questions. <br />A considered shortlist.</p>
			<div class="aside-proof">
				<span class="proof-dot"></span>
				{open.length} reviewed open programmes · {openFunders} funders
			</div>
		</div>
	</header>
	<nav class="funding-tabs" aria-label="Funding tools">
		<a class="current" href="/funders" aria-current="page">Find programmes <span>01</span></a><a
			href="/grants"
		>
			Explore grant history <span>02</span>
		</a>
	</nav>
	{#if data.context.demo}<div class="context-note">
			<span class="context-tag">EXAMPLE</span>
			<p>
				A sample project for <strong>{data.context.name}</strong>. The charity and grant records are
				real; the project brief is illustrative.
			</p>
			<a href="/funders">Start your own →</a>
		</div>
	{:else if data.context.peerIds.length}<div class="context-note">
			<span class="context-tag">FROM PEERS</span>
			<p>
				{#if data.context.name}<strong>{data.context.name}</strong> ·
				{/if}{data.context.peerIds.length} peers carried over from your search.
			</p>
			<a href="/peers">Change peers →</a>
		</div>{/if}
	<div class="planner-layout">
		<aside class="project-panel">
			<div class="panel-title">
				<span class="step-circle">1</span>
				<div>
					<p class="eyebrow">START WITH YOUR PLANS</p>
					<h2>What needs funding?</h2>
				</div>
			</div>
			<form onsubmit={compare}>
				<label for="project-purpose">Purpose <span>In your own words</span></label>
				<textarea
					id="project-purpose"
					rows="4"
					maxlength="2000"
					placeholder="e.g. Free football sessions for young people, helping them stay active and build confidence."
					aria-describedby="purpose-hint"
					bind:value={description}></textarea>
				<small id="purpose-hint" class="purpose-hint">
					What do you do, and who benefits? Describe the activities you want to fund.
				</small>
				<label for="grant-amount">Grant amount requested <span>GBP · total request</span></label>
				<div class="money-input">
					<span aria-hidden="true">£</span><input
						id="grant-amount"
						type="number"
						min="0.01"
						max="100000000"
						step="0.01"
						placeholder="8,000"
						required
						bind:value={amount}
					/>
				</div>
				<label for="project-focus">Project focus</label><select
					id="project-focus"
					bind:value={focus}
				>
					{#each Object.entries(focuses) as [key, label]}<option value={key}>{label}</option>{/each}
				</select>
				<label for="project-expense">What will the grant pay for?</label><select
					id="project-expense"
					bind:value={expense}
				>
					{#each Object.entries(expenses) as [key, label]}<option value={key}>
							{label}
						</option>{/each}
				</select>
				<label for="project-start">When would the project start?</label><input
					id="project-start"
					type="date"
					min={nowText.slice(0, 10)}
					required
					bind:value={startDate}
				/>
				<label for="project-country">Where will the project take place?</label><select
					id="project-country"
					bind:value={country}
				>
					{#each countries as name}<option>{name}</option>{/each}
				</select>
				<label for="project-area">Town or region <span>For live search · optional</span></label>
				<input id="project-area" maxlength="120" placeholder="e.g. East London" bind:value={area} />
				<details class="extra-details">
					<summary>Organisation size <span>optional</span></summary>
					<div>
						<label for="annual-income">Annual organisation income (£)</label><input
							id="annual-income"
							type="number"
							min="0"
							step="0.01"
							placeholder="Leave blank if unknown"
							bind:value={income}
						/>
					</div>
				</details>
				<button
					class="compare-button"
					type="submit"
					value="live"
					formnovalidate
					disabled={liveBusy}
				>
					{liveBusy ? 'Searching the web…' : 'Search live opportunities'}
					<span aria-hidden="true">↗</span>
				</button>
				<p class="purpose-hint">
					Live search sends your purpose, amount and location to our search provider. The other
					filters apply to reviewed programmes.
				</p>
				<button class="reviewed-button" type="submit" value="reviewed">
					Compare reviewed programmes →
				</button>
				{#if submitted && resultView === 'reviewed'}<p class="live-note">
						<span></span> Results update as you change your plans.
					</p>{/if}
			</form>
			<div class="peer-context">
				<span class="peer-symbol" aria-hidden="true">↗</span>
				<div>
					{#if data.history}<strong>
							{data.history.matchedPeerIds.length} of {data.context.peerIds.length} peers have grant records
						</strong>
						<p>
							We use these connections alongside programme checks. History observed {data.history
								.observedThrough}.
						</p>
					{:else if data.historyUnavailable}<strong>Peer funding history is unavailable</strong>
						<p>You can still compare programme conditions below.</p>
					{:else}<strong>Add context from your peers</strong>
						<p>See which funds have supported similar organisations.</p>
						<a href="/peers">Start in Peer Finder →</a>{/if}
				</div>
			</div>
		</aside>
		<section class="recommendations" aria-label="Programme recommendations">
			<div class="search-modes" role="group" aria-label="Funding search mode">
				<button
					class:chosen={resultView === 'live'}
					aria-pressed={resultView === 'live'}
					onclick={() => (resultView = 'live')}
				>
					Live opportunities <span>WEB</span>
				</button>
				<button
					class:chosen={resultView === 'reviewed'}
					aria-pressed={resultView === 'reviewed'}
					onclick={() => (resultView = 'reviewed')}
				>
					Reviewed programmes <span>{open.length}</span>
				</button>
			</div>
			<div hidden={resultView !== 'live'}>
				<LiveFundingSearch
					input={{ purpose: description, country, area, amount: amount ?? 0 }}
					requestVersion={liveRequest}
					available={data.liveSearchAvailable}
					bind:busy={liveBusy}
				/>
			</div>
			<div hidden={resultView !== 'reviewed'}>
				{#if !submitted}<div class="welcome-card">
						<div class="welcome-visual" aria-hidden="true">
							<span class="visual-line"></span><span class="visual-node">£</span><span
								class="visual-label label-a"
							>
								Your plans
							</span><span class="visual-label label-b">Evidence</span><span
								class="visual-label label-c"
							>
								Next steps
							</span>
						</div>
						<p class="eyebrow">LESS GUESSWORK. A USEFUL NEXT STEP.</p>
						<h2>Start with your project.<br />Find a place to begin.</h2>
						<p>
							We compare your request with published programme conditions and show exactly what
							matches, what doesn’t, and what still needs a check.
						</p>
						<a class="demo-link" href="/funders?demo=youth-club">
							Try a youth sport project · £8,000 <span>↗</span>
						</a>
						<div class="welcome-steps">
							<div>
								<span>01</span><strong>Check the fit</strong>
								<p>Amount, purpose, costs and timing.</p>
							</div>
							<div>
								<span>02</span><strong>Follow the evidence</strong>
								<p>Real awards to your peers.</p>
							</div>
							<div>
								<span>03</span><strong>Take the next step</strong>
								<p>Official guidance, ready to review.</p>
							</div>
						</div>
					</div>
				{:else if assessment.error}<div class="form-message" role="alert">
						<h2>A quick detail to check</h2>
						<p>{assessment.error}</p>
					</div>
				{:else}
					<div class="results-heading">
						<div>
							<p class="eyebrow">YOUR FUNDING SHORTLIST</p>
							<h2>A few places to begin.</h2>
						</div>
						<span class="result-total">{shortlist.length + checks.length} leads</span>
					</div>
					<p class="results-explainer">
						Confirmed mismatches are set aside. These are preliminary checks; each programme has
						further eligibility requirements.
					</p>
					{#if description.trim() && !visible.some((match) => match.purpose.score > 0)}
						<p class="purpose-hint">
							No wording overlap found in this view. Try a few English keywords about your
							activities or beneficiaries; the programme checks still apply.
						</p>
					{/if}
					<div class="result-filters" role="group" aria-label="Filter programme results">
						<button
							class:active={filter === 'leads'}
							aria-pressed={filter === 'leads'}
							onclick={() => switchFilter('leads')}
						>
							All leads <span>{shortlist.length + checks.length}</span>
						</button>
						<button
							class:active={filter === 'shortlist'}
							aria-pressed={filter === 'shortlist'}
							onclick={() => switchFilter('shortlist')}
						>
							Worth exploring <span>{shortlist.length}</span>
						</button>
						<button
							class:active={filter === 'check'}
							aria-pressed={filter === 'check'}
							onclick={() => switchFilter('check')}
						>
							To check <span>{checks.length}</span>
						</button>
						<button
							class:active={filter === 'not-fit'}
							aria-pressed={filter === 'not-fit'}
							onclick={() => switchFilter('not-fit')}
						>
							Not a fit <span>{excluded.length}</span>
						</button>
					</div>
					<p class="sr-only" aria-live="polite">
						{shortlist.length} programmes worth exploring, {checks.length} need further checks, {excluded.length}
						have a mismatch.
					</p>
					<div class="programme-list">
						{#each visible.slice(0, limit) as match (match.programme.id)}<ProgrammeCard
								{match}
							/>{:else}<div class="form-message">
								<h3>
									{filter === 'shortlist'
										? 'More information is needed'
										: filter === 'not-fit'
											? 'No confirmed mismatches'
											: 'No programmes in this view'}
								</h3>
								<p>
									{filter === 'shortlist'
										? 'Explore “To check” for programmes where the published conditions need clarification. We do not turn missing information into a match.'
										: 'Try another view or adjust your project plans.'}
								</p>
							</div>{/each}
					</div>
					{#if visible.length > limit}<button class="show-more" onclick={() => (limit += 5)}>
							Show more programmes <span>{visible.length - limit} remaining ↓</span>
						</button>{/if}
					<div class="results-footnote">
						<span aria-hidden="true">◈</span>
						<p>
							Matching uses checked conditions, your selected focus and purpose word overlap. Peer
							support is a supporting signal, not a chance of success. An old award does not mean
							the funder is open today.
						</p>
					</div>
				{/if}
			</div>
		</section>
	</div>
</div>

<style>
	.search-modes {
		display: flex;
		gap: 8px;
		flex-wrap: wrap;
		margin-bottom: 25px;
	}
	.search-modes button {
		border: 1px solid #cfdcc8;
		background: transparent;
		color: #627958;
		font-size: 12px;
		padding: 11px 14px;
		border-radius: 8px;
	}
	.search-modes button.chosen {
		background: #294d36;
		border-color: #294d36;
		color: white;
	}
	.search-modes span {
		font-size: 8px;
		margin-left: 8px;
		opacity: 0.7;
	}
	.reviewed-button {
		width: 100%;
		background: transparent;
		color: #46683b;
		border: 1px solid #d0dfc4;
		font-size: 11px;
		padding: 11px 12px;
	}
	.purpose-hint {
		display: block;
		font-size: 11px;
		line-height: 1.6;
		color: var(--mute);
		margin: 7px 0 15px;
	}
	:global(.shell:has(.funders-page) > main),
	:global(.shell:has(.funders-page) > .topbar) {
		animation: none;
	}
	form select {
		min-height: 42px;
		appearance: none;
		padding-right: 30px;
		background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' fill='none' stroke='%235d7056' stroke-width='1.5'%3E%3Cpath d='m4 6 4 4 4-4'/%3E%3C/svg%3E");
		background-repeat: no-repeat;
		background-position: right 10px center;
	}
	.funders-page {
		padding: 9px 0 20px;
	}
	.funders-hero {
		display: grid;
		grid-template-columns: 1.5fr 1fr;
		align-items: center;
		gap: 56px;
		padding: 20px 0 38px;
	}
	.tiny-star {
		font-size: 18px;
		margin-right: 7px;
		color: #7d8b40;
	}
	.funders-hero h1 {
		font-size: clamp(2.7rem, 5vw, 4rem);
		line-height: 1.06;
		margin: 17px 0 19px;
		letter-spacing: -0.045em;
	}
	.funders-hero h1 em {
		font-style: normal;
		color: #52714c;
	}
	.hero-description {
		font-size: 15px;
		line-height: 1.75;
		max-width: 440px;
		color: var(--mute);
		margin: 0;
	}
	.hero-aside {
		border-left: 1px solid #cfdbce;
		padding: 10px 0 10px 38px;
		justify-self: end;
	}
	.aside-label {
		font-size: 10px;
		letter-spacing: 0.13em;
		font-weight: 700;
		color: #718063;
	}
	.hero-aside > p {
		font-family: 'Fraunces', Georgia, serif;
		font-size: 23px;
		line-height: 1.4;
		margin: 16px 0 22px;
	}
	.aside-proof {
		font-size: 10px;
		color: var(--mute);
		display: flex;
		align-items: center;
		gap: 7px;
	}
	.proof-dot {
		width: 6px;
		height: 6px;
		border-radius: 50%;
		background: #75915c;
	}
	.funding-tabs {
		display: flex;
		gap: 28px;
		border-bottom: 1px solid #cddacb;
		margin-bottom: 25px;
	}
	.funding-tabs a {
		padding: 14px 0;
		border-radius: 0;
		font-size: 13px;
		font-weight: 600;
		color: var(--mute);
		background: none;
		box-shadow: none;
	}
	.funding-tabs a.current {
		border-bottom: 2px solid var(--pine);
		color: var(--pine);
	}
	.funding-tabs a span {
		font-size: 9px;
		opacity: 0.55;
		margin-left: 12px;
	}
	.context-note {
		display: flex;
		align-items: center;
		gap: 15px;
		border: 1px solid #d9e2d3;
		background: #f1f5e9;
		border-radius: 10px;
		padding: 13px 17px;
		margin-bottom: 24px;
		font-size: 11px;
	}
	.context-note p {
		flex: 1;
		margin: 0;
		line-height: 1.6;
	}
	.context-tag {
		font-size: 9px;
		letter-spacing: 0.1em;
		font-weight: 700;
		color: #657248;
	}
	.context-note a {
		font-size: 11px;
		white-space: nowrap;
		font-weight: 600;
	}
	.planner-layout {
		display: grid;
		grid-template-columns: 320px minmax(0, 1fr);
		align-items: start;
		gap: 32px;
	}
	.project-panel {
		padding: 24px;
		background: #fffdf7;
		border: 1px solid #e1e3d4;
		border-radius: 18px;
		box-shadow: 0 4px 22px #4b593505;
	}
	.panel-title {
		display: flex;
		align-items: center;
		gap: 12px;
		margin-bottom: 25px;
	}
	.panel-title .eyebrow {
		font-size: 9px;
		letter-spacing: 0.09em;
	}
	.panel-title h2 {
		font-size: 1.25rem;
		margin-top: 5px;
	}
	.step-circle {
		display: grid;
		place-items: center;
		width: 30px;
		height: 30px;
		border: 1px solid #d8dfc7;
		border-radius: 50%;
		color: #768449;
		font-family: 'Fraunces', Georgia, serif;
		font-size: 15px;
	}
	form label {
		font-size: 11px;
		margin: 17px 0 7px;
		display: flex;
		justify-content: space-between;
		align-items: baseline;
		gap: 6px;
	}
	form label:first-child {
		margin-top: 0;
	}
	form label > span {
		font-size: 9px;
		font-weight: 400;
		color: #788173;
	}
	form input,
	form select,
	form textarea {
		font-size: 12px;
		border-radius: 8px;
		padding: 11px 12px;
		border-color: #dce1d6;
	}
	form input[type='date'] {
		min-width: 0;
		min-height: 42px;
	}
	.money-input {
		position: relative;
	}
	.money-input > span {
		position: absolute;
		left: 14px;
		top: 10px;
		font-size: 22px;
		color: #6c7860;
	}
	.money-input input {
		font-size: 25px;
		font-family: 'Fraunces', Georgia, serif;
		padding: 10px 14px 10px 34px;
		height: 55px;
	}
	form textarea {
		min-height: 85px;
	}
	.extra-details {
		margin-top: 19px;
		padding-top: 15px;
		border-top: 1px solid #e7e9df;
	}
	.extra-details summary {
		font-size: 11px;
		cursor: pointer;
		color: #566349;
	}
	.extra-details summary > span {
		font-size: 9px;
		color: #7a8373;
		margin-left: 5px;
	}
	.extra-details > div {
		padding-top: 13px;
	}
	.compare-button {
		display: flex;
		justify-content: space-between;
		width: 100%;
		margin-top: 24px;
		padding: 13px 15px;
		font-size: 12px;
		border-radius: 9px;
		background: #244b35;
	}
	.live-note {
		font-size: 10px;
		color: #778069;
		margin: 10px 0 0;
		text-align: center;
	}
	.live-note span {
		display: inline-block;
		background: #85a161;
		width: 5px;
		height: 5px;
		border-radius: 50%;
		margin-right: 4px;
	}
	.peer-context {
		border-top: 1px solid #e2e7d8;
		margin-top: 25px;
		padding-top: 18px;
		display: flex;
		gap: 9px;
	}
	.peer-symbol {
		font-size: 20px;
		color: #8c9a68;
	}
	.peer-context strong {
		font-size: 11px;
		font-weight: 600;
	}
	.peer-context p {
		font-size: 10px;
		color: #78816e;
		line-height: 1.6;
		margin: 5px 0;
	}
	.peer-context a {
		font-size: 10px;
		font-weight: 700;
	}
	.recommendations {
		min-width: 0;
	}
	.welcome-card {
		border: 1px solid #dae3d7;
		background: linear-gradient(145deg, #fff 10%, #f7faf2);
		border-radius: 20px;
		min-height: 650px;
		padding: 45px 35px;
		text-align: center;
	}
	.welcome-card > .eyebrow {
		font-size: 9px;
		color: #819169;
		letter-spacing: 0.11em;
	}
	.welcome-card h2 {
		font-size: clamp(1.8rem, 3vw, 2.25rem);
		line-height: 1.2;
		margin: 17px 0;
	}
	.welcome-card > p:not(.eyebrow) {
		font-size: 13px;
		color: var(--mute);
		max-width: 380px;
		margin: 0 auto;
		line-height: 1.8;
	}
	.demo-link {
		display: inline-flex;
		gap: 15px;
		align-items: center;
		text-decoration: none;
		font-size: 12px;
		font-weight: 600;
		border: 1px solid #ccd9be;
		border-radius: 8px;
		padding: 12px 17px;
		margin-top: 26px;
		background: #f5f7ed;
	}
	.demo-link:hover {
		background: #eaf0dd;
	}
	.welcome-steps {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		text-align: left;
		border-top: 1px solid #e1e8da;
		padding-top: 25px;
		margin-top: 40px;
		gap: 20px;
	}
	.welcome-steps span {
		color: #a3ad8f;
		font-size: 10px;
		display: block;
		margin-bottom: 9px;
	}
	.welcome-steps strong {
		font-size: 11px;
	}
	.welcome-steps p {
		font-size: 10px;
		color: #79836d;
		line-height: 1.6;
		margin: 5px 0;
	}
	.welcome-visual {
		height: 154px;
		width: 260px;
		margin: 0 auto 20px;
		position: relative;
	}
	.visual-line {
		position: absolute;
		inset: 10px 30px 10px;
		border: 1px dashed #c8d6b4;
		border-radius: 50%;
		transform: rotate(-23deg);
	}
	.visual-node {
		display: grid;
		place-items: center;
		position: absolute;
		left: 100px;
		top: 45px;
		width: 60px;
		height: 60px;
		background: #e9f0db;
		border: 6px solid #f4f7ec;
		border-radius: 50%;
		font-size: 25px;
		font-family: 'Fraunces', Georgia, serif;
		color: #638346;
	}
	.visual-label {
		position: absolute;
		font-size: 10px;
		border: 1px solid #dae3cf;
		background: white;
		padding: 7px 12px;
		border-radius: 6px;
		box-shadow: 0 4px 10px #33461a05;
	}
	.label-a {
		top: 10px;
		left: 2px;
	}
	.label-b {
		top: 45px;
		right: 0;
	}
	.label-c {
		bottom: 0;
		left: 42px;
	}
	.results-heading {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 15px;
		margin: 4px 0 12px;
	}
	.results-heading .eyebrow {
		font-size: 9px;
		letter-spacing: 0.12em;
		margin-bottom: 8px;
	}
	.results-heading h2 {
		font-size: 1.8rem;
		line-height: 1.2;
	}
	.result-total {
		font-size: 10px;
		border: 1px solid #d5dfce;
		padding: 5px 10px;
		border-radius: 6px;
		color: #6b7b5a;
		white-space: nowrap;
	}
	.results-explainer {
		font-size: 12px;
		color: var(--mute);
		line-height: 1.7;
		margin: 0 0 20px;
		max-width: 510px;
	}
	.result-filters {
		display: flex;
		gap: 5px;
		margin-bottom: 20px;
		flex-wrap: wrap;
	}
	.result-filters button {
		padding: 8px 10px;
		font-size: 10px;
		border-radius: 7px;
		background: transparent;
		border: 1px solid #d9e2d4;
		color: #617255;
		font-weight: 500;
	}
	.result-filters button.active {
		background: #294d36;
		color: #fff;
		border-color: #294d36;
	}
	.result-filters button span {
		margin-left: 6px;
		font-size: 9px;
		opacity: 0.7;
	}
	.programme-list {
		display: grid;
		gap: 18px;
	}
	.show-more {
		display: flex;
		width: 100%;
		justify-content: space-between;
		margin-top: 20px;
		background: transparent;
		border: 1px solid #d5dfce;
		color: #47613b;
		font-size: 12px;
		padding: 14px 17px;
	}
	.show-more:hover {
		background: #e8efdf;
	}
	.show-more span {
		font-size: 10px;
		font-weight: 400;
	}
	.form-message {
		border: 1px solid #e1e6d7;
		background: #fffdf7;
		padding: 30px;
		border-radius: 16px;
	}
	.form-message h2,
	.form-message h3 {
		font-size: 1.3rem;
	}
	.form-message p {
		font-size: 13px;
		color: var(--mute);
		line-height: 1.7;
	}
	.results-footnote {
		display: flex;
		gap: 12px;
		align-items: flex-start;
		margin-top: 23px;
		color: #849071;
	}
	.results-footnote p {
		margin: 0;
		font-size: 10px;
		line-height: 1.7;
	}
	.results-footnote > span {
		font-size: 17px;
	}
	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		padding: 0;
		margin: -1px;
		overflow: hidden;
		clip: rect(0, 0, 0, 0);
		white-space: nowrap;
		border: 0;
	}
	@media (max-width: 960px) {
		.planner-layout {
			grid-template-columns: 285px minmax(0, 1fr);
			gap: 20px;
		}
		.project-panel {
			padding: 20px;
		}
		.funders-hero {
			gap: 30px;
		}
		.hero-aside {
			padding-left: 24px;
		}
		.welcome-card {
			padding: 32px 24px;
		}
		.welcome-steps {
			gap: 12px;
		}
	}
	@media (max-width: 760px) {
		.funders-hero {
			grid-template-columns: 1fr;
			padding-top: 12px;
			gap: 22px;
		}
		.hero-aside {
			justify-self: stretch;
			padding: 15px 0;
			border-left: 0;
			border-top: 1px solid #d4dfcd;
		}
		.hero-aside > p {
			font-size: 17px;
			margin: 8px 0 12px;
		}
		.hero-aside > p br {
			display: none;
		}
		.hero-aside > p br::after {
			content: ' ';
		}
		.planner-layout {
			grid-template-columns: 1fr;
		}
		.project-panel {
			padding: 24px;
		}
		.context-note {
			align-items: flex-start;
			flex-wrap: wrap;
			gap: 9px;
		}
		.context-note p {
			flex-basis: 75%;
		}
		.context-note a {
			margin-left: auto;
		}
		.welcome-card {
			min-height: 0;
		}
		.funding-tabs {
			gap: 25px;
		}
		.funding-tabs a {
			font-size: 12px;
		}
		.funding-tabs a span {
			margin-left: 5px;
		}
		.results-heading {
			margin-top: 12px;
		}
		.welcome-steps {
			grid-template-columns: 1fr;
			gap: 17px;
		}
		.welcome-steps span {
			margin-bottom: 3px;
		}
		.result-filters button {
			font-size: 11px;
		}
	}
	@media (max-width: 760px) {
		:global(.shell:has(.funders-page) > .topbar) {
			position: static;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		* {
			scroll-behavior: auto;
			transition: none;
		}
	}
</style>
