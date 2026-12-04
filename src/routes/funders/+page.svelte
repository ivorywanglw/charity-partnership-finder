<script lang="ts">
	import FunderPlanner from '#lib/funding/FunderPlanner.svelte';
	let { data } = $props();
</script>

<svelte:head>
	<title>Funders — Steward Kit</title><meta
		name="description"
		content="Find grant programmes for your project, compare published conditions and see funding evidence from similar charities."
	/>
</svelte:head>
{#key JSON.stringify(data.context)}<FunderPlanner {data} />{/key}
