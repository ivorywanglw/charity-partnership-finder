<script lang="ts">
	import { untrack } from 'svelte';
	import FunderPlanner from './FunderPlanner.svelte';
	import FundingTogether from '../collaborate/FundingTogether.svelte';
	import type { PairMember } from '../collaborate/funding.ts';
	import { plannerProjectKey, type PlannerData } from './planner.ts';
	let {
		href,
		active,
		onChangePeers,
		partners = []
	}: {
		href: string;
		active: boolean;
		onChangePeers: () => void;
		partners?: PairMember[];
	} = $props();
	let data = $state<PlannerData | null>(null);
	let loadedHref = $state('');
	let error = $state('');
	let loading = $state(false);
	let retry = $state(0);
	$effect(() => {
		const target = href;
		retry;
		if (!active) return;
		if (target === untrack(() => loadedHref)) {
			loading = false;
			error = '';
			return;
		}
		const controller = new AbortController();
		loading = true;
		error = '';
		void (async () => {
			try {
				const response = await fetch(`/api/funders/planner${target.slice('/funders'.length)}`, {
					signal: controller.signal
				});
				if (!response.ok)
					throw new Error('Funding programmes could not be loaded. Please try again.');
				const result = (await response.json()) as PlannerData;
				if (!controller.signal.aborted) {
					data = result;
					loadedHref = target;
				}
			} catch (cause) {
				if (!controller.signal.aborted) error = (cause as Error).message;
			} finally {
				if (!controller.signal.aborted) loading = false;
			}
		})();
		return () => controller.abort();
	});
</script>

{#if loading}<p class="notice" role="status">Connecting your peers to funding programmes…</p>{/if}
{#if error}
	<div class="notice" role="alert">
		<p>{error}</p>
		<button type="button" onclick={() => retry++}>Try again</button>
	</div>
{/if}
{#if data}
	<!-- Keep the form mounted while peer evidence updates; hide stale context until it arrives. -->
	<div hidden={loadedHref !== href}>
		<FundingTogether {data} {partners} onPickPartners={onChangePeers} />
		{#key plannerProjectKey(data.context)}
			<FunderPlanner {data} {onChangePeers} />
		{/key}
	</div>
{/if}

<style>
	.notice {
		padding: 1rem;
		border: 1px solid var(--line);
		border-radius: var(--radius);
		background: var(--surface);
	}
	[hidden] {
		display: none !important;
	}
</style>
