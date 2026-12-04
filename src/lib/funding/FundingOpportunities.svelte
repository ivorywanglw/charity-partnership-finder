<script lang="ts">
	import { onMount } from 'svelte';
	import { opportunityLabels, opportunityStatus, type Opportunity } from './opportunities.ts';
	let { programmes, serverTime }: { programmes: Opportunity[]; serverTime: string } = $props();
	let clientTime = $state<string | null>(null);
	let now = $derived(new Date(clientTime ?? serverTime));
	onMount(() => {
		const tick = () => {
			clientTime = new Date().toISOString();
		};
		tick();
		const timer = setInterval(tick, 60_000);
		return () => clearInterval(timer);
	});
</script>

<div class="programmes">
	{#each programmes as programme (programme.id)}
		{@const status = opportunityStatus(programme, now)}
		<div class="programme">
			<span class:open={status === 'open'} class="status">{opportunityLabels[status]}</span>
			<a href={programme.sourceUrl} target="_blank" rel="noreferrer">{programme.title} ↗</a>
			<p>{programme.amount}</p>
			<details>
				<summary>Scope and eligibility to check</summary>
				<p>{programme.eligibility}</p>
			</details>
			<small>
				Reviewed {programme.reviewedAt} · {programme.deadlineAt
					? `Deadline ${programme.deadlineAt}`
					: 'Check the source for application timing'}
			</small>
		</div>
	{:else}
		<p class="unchecked">Current application status has not been checked for this funder.</p>
	{/each}
</div>

<style>
	.programmes {
		margin-top: 1rem;
	}
	.programme {
		border-top: 1px solid #e1e5dc;
		padding: 0.9rem 0 0.3rem;
	}
	a {
		display: block;
		color: #27573c;
		font-weight: 600;
		margin: 0.4rem 0;
	}
	p {
		font-size: 0.85rem;
		line-height: 1.55;
		margin: 0.35rem 0;
	}
	.status {
		font-size: 0.72rem;
		color: #695f47;
		background: #f2ece0;
		padding: 0.25rem 0.5rem;
		border-radius: 4px;
	}
	.status.open {
		color: #315a40;
		background: #e7f0e5;
	}
	summary {
		font-size: 0.8rem;
		cursor: pointer;
		color: #596254;
	}
	small {
		display: block;
		font-size: 0.7rem;
		color: #6c7168;
		margin-top: 0.5rem;
	}
	.unchecked {
		color: #74776d;
	}
</style>
