<script lang="ts">
	/** Visible marker for illustrative (fake) data. Show it wherever fake values appear. */
	let { compact = false }: { compact?: boolean } = $props();
</script>

<span class="illustrative" role="note" title="Illustrative values for interface development. Not real data.">
	{compact ? 'Illustrative' : 'Illustrative data, not real'}
</span>

<style>
	.illustrative {
		display: inline-flex;
		align-items: center;
		gap: 0.25rem;
		padding: 0.1rem 0.45rem;
		border: 1px dashed #b45309;
		border-radius: 999px;
		background: #fffbeb;
		color: #92400e;
		font-size: 0.72rem;
		font-weight: 600;
		letter-spacing: 0.01em;
		white-space: nowrap;
	}
</style>
