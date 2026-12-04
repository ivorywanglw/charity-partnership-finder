<script lang="ts">
	/**
	 * Paired bars per borough: indicator value beside listed services. Alphabetical, never ranked.
	 * Each bar carries its number as text; missing values say "No data" and draw no bar.
	 */
	import type { SelectedArea } from '#lib/place/types.js';
	import type { AreaValue, Indicator, ProvisionRow } from './data.js';
	import { BASIS_LABEL, formatCount, formatValue } from './format.js';

	let {
		indicator,
		needRows,
		provisionRows,
		activityLabel,
		selectedCode,
		onSelect
	}: {
		indicator: Indicator;
		needRows: AreaValue[];
		provisionRows: ProvisionRow[];
		activityLabel: string;
		selectedCode: string | null;
		onSelect: (area: SelectedArea) => void;
	} = $props();

	const uid = $props.id();
	const provisionByCode = $derived(new Map(provisionRows.map((r) => [r.code, r])));
	const rows = $derived(
		[...needRows]
			.sort((a, b) => a.name.localeCompare(b.name, 'en-GB'))
			.map((r) => ({ ...r, provision: provisionByCode.get(r.code) ?? null }))
	);
	const maxValue = $derived(Math.max(0, ...needRows.map((r) => r.value ?? 0)));
	const maxCount = $derived(Math.max(0, ...provisionRows.map((r) => r.count ?? 0)));
	const width = (v: number, max: number) => (max > 0 ? `${Math.max(1.5, (v / max) * 100)}%` : '0%');
</script>

<div class="pairs">
	<p class="key" aria-hidden="true">
		<span><i class="chip need"></i>{indicator.label}</span>
		<span><i class="chip prov"></i>Listed services: {activityLabel}</span>
	</p>
	<p class="hint">
		Each bar has its own scale, so compare patterns rather than lengths. Boroughs are in alphabetical order.
	</p>
	<span id="{uid}-label" class="sr-only">{indicator.label} and listed services by borough</span>
	<ul class="pair-list" role="list" aria-labelledby="{uid}-label">
		{#each rows as row (row.code)}
			<li class:active={row.code === selectedCode}>
				<button
					type="button"
					class="name"
					aria-pressed={row.code === selectedCode}
					onclick={() => onSelect({ code: row.code, name: row.name, level: 'borough' })}
				>
					{row.name}
				</button>
				<span class="bar-row">
					<span class="sr-only">{indicator.label}:</span>
					<span class="track" aria-hidden="true">
						{#if row.value !== null}
							<span class="fill need" style:width={width(row.value, maxValue)}></span>
						{:else}
							<span class="fill missing"></span>
						{/if}
					</span>
					<span class="num" class:nodata={row.value === null}>{formatValue(row.value, indicator.unit)}</span>
				</span>
				<span class="bar-row" title={row.provision ? BASIS_LABEL[row.provision.basis] : undefined}>
					<span class="sr-only">Listed services:</span>
					<span class="track" aria-hidden="true">
						{#if row.provision && row.provision.count !== null}
							<span class="fill prov" style:width={row.provision.count === 0 ? '0%' : width(row.provision.count, maxCount)}
							></span>
						{:else}
							<span class="fill missing"></span>
						{/if}
					</span>
					<span class="num" class:nodata={row.provision?.count == null}>{formatCount(row.provision?.count)}</span>
				</span>
			</li>
		{/each}
	</ul>
</div>

<style>
	.pairs {
		display: grid;
		gap: 0.35rem;
	}
	.key {
		display: flex;
		flex-wrap: wrap;
		gap: 0.25rem 0.9rem;
		margin: 0;
		font-size: 0.75rem;
		color: var(--ink-soft);
	}
	.key span {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
	}
	.chip {
		display: inline-block;
		width: 0.85rem;
		height: 0.5rem;
		border-radius: 0.15rem;
	}
	.chip.need,
	.fill.need {
		background: var(--accent);
	}
	.chip.prov,
	.fill.prov {
		background: #64748b;
	}
	.hint {
		margin: 0;
		font-size: 0.72rem;
		color: var(--mute);
	}
	.pair-list {
		list-style: none;
		margin: 0;
		padding: 0.2rem 0.1rem;
		max-height: 19rem;
		overflow: auto;
		display: grid;
		gap: 0.1rem;
		border-top: 1px solid var(--line);
		border-bottom: 1px solid var(--line);
	}
	li {
		display: grid;
		grid-template-columns: minmax(6.5rem, 9rem) 1fr;
		grid-template-rows: auto auto;
		column-gap: 0.5rem;
		align-items: center;
		padding: 0.2rem 0.3rem;
		border-radius: 0.35rem;
	}
	li.active {
		background: var(--accent-soft);
	}
	.name {
		grid-row: span 2;
		background: transparent;
		color: var(--ink);
		border: 0;
		padding: 0.1rem 0;
		font-size: 0.76rem;
		font-weight: 600;
		text-align: left;
		line-height: 1.2;
		border-radius: 0.25rem;
	}
	.name:hover:not(:disabled) {
		background: transparent;
		color: var(--accent-ink);
		text-decoration: underline;
	}
	.bar-row {
		display: grid;
		grid-template-columns: 1fr 4.6rem;
		gap: 0.4rem;
		align-items: center;
	}
	.track {
		height: 0.42rem;
		border-radius: 999px;
		background: #e7efec;
		overflow: hidden;
	}
	.fill {
		display: block;
		height: 100%;
		border-radius: 999px;
	}
	.fill.missing {
		width: 100%;
		background: repeating-linear-gradient(
			-45deg,
			transparent 0 3px,
			rgba(91, 115, 110, 0.28) 3px 5px
		);
	}
	.num {
		font-size: 0.72rem;
		font-variant-numeric: tabular-nums;
		text-align: right;
		color: var(--ink-soft);
		white-space: nowrap;
	}
	.num.nodata {
		font-style: italic;
		color: var(--mute);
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
</style>
