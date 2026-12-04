<script lang="ts">
	import FunderPlanner from '#lib/funding/FunderPlanner.svelte';
	import FundingShell from '#lib/funding/FundingShell.svelte';
	let { data } = $props();
</script>

<svelte:head>
	<title>Funders · Charity Peer Finder</title><meta
		name="description"
		content="Find grant programmes for your project, compare published conditions and see funding evidence from similar charities."
	/>
</svelte:head>
<FundingShell backHref={data.context.backHref}>
	{#key JSON.stringify(data.context)}<FunderPlanner {data} />{/key}
</FundingShell>
