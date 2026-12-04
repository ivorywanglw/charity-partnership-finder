<script lang="ts">
	import { onDestroy, untrack } from 'svelte';
	import { parseLiveInput, type LiveFundingInput, type LiveFundingResponse } from './live.ts';
	let {
		input,
		requestVersion,
		available,
		busy = $bindable(false)
	}: {
		input: LiveFundingInput;
		requestVersion: number;
		available: boolean;
		busy?: boolean;
	} = $props();
	let result = $state<LiveFundingResponse | null>(null);
	let error = $state('');
	let resultKey = $state('');
	let controller: AbortController | null = null;
	let currentKey = $derived(JSON.stringify(input));
	let changed = $derived(result !== null && resultKey !== currentKey);
	const date = (value: string) =>
		new Date(value).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });
	async function search() {
		let payload: LiveFundingInput;
		try {
			payload = parseLiveInput(input);
		} catch (e) {
			error = (e as Error).message;
			return;
		}
		controller?.abort();
		const active = new AbortController();
		controller = active;
		const capturedKey = JSON.stringify(input);
		busy = true;
		error = '';
		result = null;
		try {
			const response = await fetch('/api/funders/live', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify(payload),
				signal: active.signal
			});
			const data = (await response.json()) as LiveFundingResponse & { error?: string };
			if (!response.ok) throw new Error(data.error ?? 'Search could not finish. Please try again.');
			if (!Array.isArray(data.results) || !data.input || typeof data.searchedAt !== 'string')
				throw new Error('Search returned an unreadable response. Please try again.');
			if (controller !== active) return;
			result = data;
			resultKey = capturedKey;
		} catch (e) {
			if (!active.signal.aborted) error = (e as Error).message;
		} finally {
			if (controller === active) busy = false;
		}
	}
	$effect(() => {
		if (requestVersion > 0)
			untrack(() => {
				void search();
			});
	});
	onDestroy(() => controller?.abort());
</script>

<div class="live-funding" aria-busy={busy}>
	<header class="live-heading">
		<div>
			<p class="eyebrow">BEYOND THE CATALOGUE</p>
			<h2>Find what’s out there.</h2>
		</div>
		<span class="web-badge">↗ Web search</span>
	</header>
	<p class="intro">
		Discover funding pages for your purpose, amount and location. Read the source before applying: a
		search result does not confirm an open or eligible grant.
	</p>
	{#if busy}
		<div class="live-state" role="status">
			<span class="search-orbit" aria-hidden="true">↗</span>
			<h3>Looking for your next opportunity…</h3>
			<p>
				Searching the web and reading up to five source pages. This can take around half a minute.
			</p>
		</div>
	{:else if error}
		<div class="live-state error" role="alert">
			<h3>We couldn’t finish that search</h3>
			<p>{error}</p>
			<p>You can edit your purpose and search again, or switch to Reviewed programmes.</p>
		</div>
	{:else if result}
		<div class="search-summary">
			<strong>
				{result.results.length} source {result.results.length === 1 ? 'page' : 'pages'} found
			</strong>
			<span>
				{result.cache === 'fresh'
					? 'Searched'
					: result.cache === 'cached'
						? 'Saved search from'
						: 'Earlier search from'}
				{date(result.searchedAt)}
			</span>
			<p>
				“{result.input.purpose}” · {result.input.area ? `${result.input.area}, ` : ''}{result.input
					.country} · £{result.input.amount.toLocaleString('en-GB')} requested
			</p>
		</div>
		{#if changed}<p class="notice" role="status">
				Your plans changed. Use Search live opportunities again to update these results.
			</p>{/if}
		{#if result.notice}<p class="notice">{result.notice}</p>{/if}
		{#if result.results.length === 0}<div class="live-state">
				<h3>No source pages found this time</h3>
				<p>
					Try a broader purpose or leave the town / region blank. Reviewed programmes are also
					available.
				</p>
			</div>{/if}
		<div class="live-results">
			{#each result.results as lead (lead.url)}
				<article class="live-card">
					<div class="source-line">
						<span>{lead.host}</span><span class="source-kind">
							{lead.sourceKind === 'known-funder'
								? 'Known funder website'
								: lead.sourceKind === 'government'
									? 'Government website'
									: 'Discovered website · verify publisher'}
						</span>
					</div>
					<h3>
						<a href={lead.url} target="_blank" rel="noreferrer">
							{lead.title} <span aria-hidden="true">↗</span>
						</a>
					</h3>
					<p class="window-label">? Application window not confirmed</p>
					{#if lead.excerpt}<p class="excerpt">{lead.excerpt}</p>{/if}
					{#if lead.evidence.length}<details>
							<summary>
								What the source page says <span>{lead.evidence.length} excerpts</span>
							</summary>
							<dl>
								{#each lead.evidence as evidence}<dt>{evidence.label}</dt>
									<dd>{evidence.text}</dd>{/each}
							</dl>
							<p class="evidence-note">
								Page excerpts can describe different rounds or multiple programmes. Confirm the
								dates, total amount and eligibility on the linked page.
							</p>
						</details>{/if}
					<footer>
						<span>
							{lead.pageReadAt
								? `Page retrieved ${date(lead.pageReadAt)}`
								: 'Search excerpt only · page could not be read'}
						</span><a href={lead.url} target="_blank" rel="noreferrer">
							{lead.sourceKind === 'discovered' ? 'Check source' : 'Open source'} ↗
						</a>
					</footer>
				</article>
			{/each}
		</div>
		<p class="search-note">
			Search by Tavily. Results may include directories or closed rounds. Saved searches are reused
			for up to 12 hours; source retrieval is not an eligibility review.
		</p>
	{:else}
		<div class="live-state welcome">
			<span class="search-orbit" aria-hidden="true">↗</span>
			<h3>Your purpose is the starting point.</h3>
			<p>
				Describe the work you want to fund, add an amount and location, then choose <strong>
					Search live opportunities
				</strong>.
			</p>
			<div class="examples">
				<span>Youth football</span><span>Refugee advice</span><span>Community gardens</span>
			</div>
			{#if !available}<p class="notice">
					Live search is not connected yet. Reviewed programmes are available now.
				</p>{/if}
		</div>
	{/if}
</div>

<style>
	.live-funding {
		min-width: 0;
	}
	.live-heading {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 15px;
	}
	.eyebrow {
		font-size: 9px;
		letter-spacing: 0.12em;
		margin-bottom: 8px;
	}
	.live-heading h2 {
		font-size: 1.8rem;
		line-height: 1.2;
	}
	.web-badge {
		white-space: nowrap;
		font-size: 10px;
		border: 1px solid #cbdac5;
		border-radius: 7px;
		padding: 7px 9px;
		color: #526a46;
	}
	.intro {
		font-size: 12px;
		color: var(--mute);
		line-height: 1.7;
		margin: 16px 0 20px;
	}
	.live-state {
		border: 1px solid #d9e3d4;
		background: linear-gradient(145deg, #fff, #f5f8ef);
		border-radius: 18px;
		padding: 38px 30px;
		text-align: center;
		min-height: 280px;
		display: flex;
		flex-direction: column;
		justify-content: center;
		align-items: center;
	}
	.live-state h3 {
		font-size: 1.5rem;
		margin: 16px 0 12px;
	}
	.live-state p {
		font-size: 13px;
		max-width: 390px;
		color: var(--mute);
		line-height: 1.8;
		margin: 6px 0;
	}
	.search-orbit {
		width: 62px;
		height: 62px;
		border-radius: 50%;
		display: grid;
		place-items: center;
		background: #e6efd9;
		color: #6b874f;
		font-size: 30px;
		border: 7px solid #f0f5e8;
	}
	.examples {
		display: flex;
		justify-content: center;
		gap: 8px;
		flex-wrap: wrap;
		margin-top: 24px;
	}
	.examples span {
		border: 1px solid #d5dfcd;
		border-radius: 7px;
		font-size: 11px;
		padding: 7px 10px;
		color: #617353;
	}
	.search-summary {
		padding: 15px 18px;
		background: #edf3e6;
		border: 1px solid #d7e2cd;
		border-radius: 10px;
		margin-bottom: 18px;
	}
	.search-summary strong {
		font-size: 13px;
	}
	.search-summary > span {
		display: block;
		font-size: 10px;
		color: var(--mute);
		margin-top: 5px;
	}
	.search-summary p {
		font-size: 11px;
		line-height: 1.7;
		margin: 9px 0 0;
		overflow-wrap: anywhere;
	}
	.notice {
		padding: 12px 15px;
		border: 1px solid #e4d9b9;
		border-radius: 8px;
		background: #faf6e9;
		font-size: 12px;
		line-height: 1.7;
		color: #796335;
	}
	.live-results {
		display: grid;
		gap: 18px;
	}
	.live-card {
		border: 1px solid #dbe4dc;
		border-radius: 18px;
		background: white;
		padding: 24px;
		overflow-wrap: anywhere;
	}
	.source-line {
		display: flex;
		gap: 10px;
		align-items: center;
		justify-content: space-between;
		color: #778770;
		font-size: 10px;
		flex-wrap: wrap;
	}
	.source-kind {
		font-size: 9px;
		border: 1px solid #e0e7dc;
		border-radius: 5px;
		padding: 4px 6px;
	}
	.live-card h3 {
		font-size: 1.4rem;
		margin: 15px 0 10px;
		line-height: 1.3;
	}
	.live-card h3 a {
		text-decoration: none;
		color: var(--ink);
	}
	.live-card h3 a:hover {
		text-decoration: underline;
	}
	.live-card h3 span {
		font-size: 16px;
		color: #849678;
	}
	.window-label {
		font-size: 10px;
		color: #856c33;
		background: #fbf5df;
		border-radius: 5px;
		padding: 7px 9px;
		display: inline-block;
		margin: 0 0 12px;
	}
	.excerpt {
		font-size: 12px;
		line-height: 1.8;
		color: var(--mute);
		white-space: pre-line;
	}
	.live-card details {
		border-top: 1px solid #e5eade;
		padding-top: 16px;
		margin-top: 18px;
	}
	.live-card summary {
		cursor: pointer;
		font-size: 11px;
		color: #526449;
	}
	.live-card summary span {
		font-size: 10px;
		color: #8a9581;
		margin-left: 8px;
	}
	.live-card dt {
		font-size: 11px;
		font-weight: 600;
		margin-top: 17px;
		color: #506b43;
	}
	.live-card dd {
		font-size: 12px;
		line-height: 1.8;
		color: var(--mute);
		margin: 5px 0 0;
		padding-left: 12px;
		border-left: 2px solid #d6e0c9;
	}
	.evidence-note,
	.search-note {
		font-size: 10px;
		color: #839078;
		line-height: 1.8;
		margin-top: 18px;
	}
	.live-card footer {
		display: flex;
		gap: 14px;
		align-items: center;
		justify-content: space-between;
		border-top: 1px solid #e7ecdf;
		margin-top: 20px;
		padding-top: 15px;
	}
	.live-card footer span {
		font-size: 9px;
		color: #809176;
	}
	.live-card footer a {
		font-size: 11px;
		font-weight: 600;
		white-space: nowrap;
	}
	@media (max-width: 760px) {
		.live-card {
			padding: 20px;
		}
		.live-card footer {
			align-items: flex-start;
			flex-direction: column;
		}
		.live-heading {
			flex-wrap: wrap;
		}
		.live-state {
			padding: 30px 20px;
		}
	}
</style>
