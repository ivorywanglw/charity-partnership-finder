<script lang="ts">
	import type { LiveFundingLead } from './live.ts';
	let { lead }: { lead: LiveFundingLead } = $props();
	const date = (value: string) =>
		new Date(value).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' });
</script>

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
				Page excerpts can describe different rounds or multiple programmes. Confirm the dates, total
				amount and eligibility on the linked page.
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

<style>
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
	.evidence-note {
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
	}
</style>
