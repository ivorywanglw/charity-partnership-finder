<script lang="ts">
	/**
	 * Paired bars per borough: indicator value beside local charities (and Open Sessions sessions
	 * where relevant). Alphabetical, never ranked. Each bar carries its number as text; missing values
	 * say "No data" and draw no bar.
	 */
	import type { SelectedArea } from '#lib/place/types.js';
	import type { IndicatorValues, ProvisionCounts } from './data.js';
	import { formatCount, formatValue } from './format.js';

	let {
		need,
		provision,
		activityLabel,
		selectedCode,
		onSelect
	}: {
		/** Borough values of the indicator, or null when it has no borough figures. */
		need: IndicatorValues | null;
		provision: ProvisionCounts;
		activityLabel: string;
		selectedCode: string | null;
		onSelect: (area: SelectedArea) => void;
	} = $props();

	const uid = $props.id();
	const needByCode = $derived(new Map((need?.rows ?? []).map((r) => [r.code, r])));
	const rows = $derived(
		[...provision.rows]
			.sort((a, b) => a.name.localeCompare(b.name, 'en-GB'))
			.map((p) => ({ ...p, value: needByCode.get(p.code)?.value ?? null }))
	);
	const needValues = $derived(
		(need?.rows ?? []).map((r) => r.value).filter((v): v is number => v !== null)
	);
	/** Bars start at 0, or at the lowest value when some are negative (e.g. a z-score). */
	const lo = $derived(Math.min(0, ...needValues));
	const hi = $derived(Math.max(0, ...needValues));
	const maxCount = $derived(Math.max(0, ...provision.rows.map((r) => r.count ?? 0)));
	const maxSessions = $derived(Math.max(0, ...provision.rows.map((r) => r.sessions ?? 0)));
	const width = (v: number, min: number, max: number) =>
		max > min ? `${Math.max(1.5, ((v - min) / (max - min)) * 100)}%` : '0%';
</script>

<div class="pairs">
	<p class="key" aria-hidden="true">
		{#if need}<span><i class="chip need"></i>{need.label}</span>{/if}
		<span><i class="chip prov"></i>Local charities: {activityLabel}</span>
		{#if provision.sessions_relevant}<span>
				<i class="chip sess"></i>Open Sessions sessions
			</span>{/if}
	</p>
	<p class="hint">
		{#if !need}This indicator has no borough figures, so only provision is shown.{/if}
		Each bar has its own scale, so compare patterns rather than lengths. Boroughs are in alphabetical
		order.
	</p>
	<span id="{uid}-label" class="sr-only">
		{need ? `${need.label} and local charities` : 'Local charities'} by borough
	</span>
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
				{#if need}
					<span class="bar-row">
						<span class="sr-only">{need.label}:</span>
						<span class="track" aria-hidden="true">
							{#if row.value !== null}
								<span class="fill need" style:width={width(row.value, lo, hi)}></span>
							{:else}
								<span class="fill missing"></span>
							{/if}
						</span>
						<span class="num" class:nodata={row.value === null}>
							{formatValue(row.value, need.measure.unit)}
						</span>
					</span>
				{/if}
				<span class="bar-row">
					<span class="sr-only">Local charities:</span>
					<span class="track" aria-hidden="true">
						{#if row.count !== null}
							<span
								class="fill prov"
								style:width={row.count === 0 ? '0%' : width(row.count, 0, maxCount)}
							></span>
						{:else}
							<span class="fill missing"></span>
						{/if}
					</span>
					<span class="num" class:nodata={row.count === null}>{formatCount(row.count)}</span>
				</span>
				{#if provision.sessions_relevant}
					<span class="bar-row">
						<span class="sr-only">Open Sessions sessions:</span>
						<span class="track" aria-hidden="true">
							{#if row.sessions !== null}
								<span
									class="fill sess"
									style:width={row.sessions === 0 ? '0%' : width(row.sessions, 0, maxSessions)}
								></span>
							{:else}
								<span class="fill missing"></span>
							{/if}
						</span>
						<span class="num" class:nodata={row.sessions === null}>
							{formatCount(row.sessions)}
						</span>
					</span>
				{/if}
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
	.chip.sess,
	.fill.sess {
		background: #b45309;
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
		column-gap: 0.5rem;
		align-items: center;
		padding: 0.2rem 0.3rem;
		border-radius: 0.35rem;
	}
	li.active {
		background: var(--accent-soft);
	}
	.name {
		grid-row: span 3;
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
		grid-column: 2;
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
