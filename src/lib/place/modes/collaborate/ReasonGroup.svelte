<script lang="ts">
	/** One collapsible reason group: count, status, order note, provenance, cards or table, CSV export. */
	import IllustrativeBadge from '#lib/place/ui/IllustrativeBadge.svelte';
	import ProvenanceNote from '#lib/place/ui/ProvenanceNote.svelte';
	import SuggestionCard from './SuggestionCard.svelte';
	import {
		STATUS_LABEL,
		csvFilename,
		formatRawValue,
		groupToCsv,
		orderNote,
		reasonOf,
		type ReasonGroup,
		type ReasonKind,
		type Suggestion
	} from './logic.js';

	let {
		group,
		boroughName,
		focus,
		purpose,
		mappedId,
		onShowOnMap
	}: {
		group: ReasonGroup;
		boroughName: string;
		focus: { id: string; name: string };
		purpose: string;
		mappedId: string | null;
		onShowOnMap: (s: Suggestion, kind: ReasonKind) => void;
	} = $props();

	let asTable = $state(false);

	function downloadCsv() {
		const blob = new Blob([groupToCsv(group)], { type: 'text/csv;charset=utf-8' });
		const url = URL.createObjectURL(blob);
		const a = document.createElement('a');
		a.href = url;
		a.download = csvFilename(group, boroughName);
		document.body.appendChild(a);
		a.click();
		a.remove();
		setTimeout(() => URL.revokeObjectURL(url), 0);
	}
</script>

<details class="group" open>
	<summary>
		<span class="title">{group.title}</span>
		<span class="count" aria-label="{group.items.length} suggestions">({group.items.length})</span>
		<span class="status {group.status}">{STATUS_LABEL[group.status].toLowerCase()}</span>
	</summary>

	<div class="body">
		<p class="description">{group.description}</p>
		{#if group.context}
			<p class="context">{group.context} {#if group.illustrative}<IllustrativeBadge compact />{/if}</p>
		{/if}
		<p class="order">{orderNote(group)}</p>
		<ProvenanceNote provenance={group.provenance} />
		<p class="planned">Planned source: {group.plannedSource}.</p>

		{#if group.items.length === 0}
			<p class="empty">
				No suggestions in this group for {boroughName}. Try another borough or widen the period.
			</p>
		{:else}
			<div class="tools">
				<button type="button" class="link" aria-pressed={asTable} onclick={() => (asTable = !asTable)}>
					{asTable ? 'Show cards' : 'Show as table'}
				</button>
				<button type="button" class="link" onclick={downloadCsv}>Download CSV</button>
				{#if group.illustrative}<IllustrativeBadge compact />{/if}
			</div>

			{#if asTable}
				<div class="table-wrap">
					<table>
						<caption class="visually-hidden">{group.title} in {boroughName}</caption>
						<thead>
							<tr>
								<th scope="col">Charity</th>
								<th scope="col">Number</th>
								<th scope="col">Works in</th>
								<th scope="col">{group.rawValueLabel}</th>
								<th scope="col">Status</th>
								<th scope="col">Evidence</th>
								<th scope="col">Source</th>
							</tr>
						</thead>
						<tbody>
							{#each group.items as s (s.charity.id)}
								{@const r = reasonOf(s, group.kind)}
								<tr>
									<th scope="row">{s.charity.name}{s.charity.national ? ' (national)' : ''}</th>
									<td>{s.charity.number}</td>
									<td>{s.charity.boroughs.join(', ')}</td>
									<td class="num">{r ? formatRawValue(r) : ''}</td>
									<td>{r ? STATUS_LABEL[r.status] : ''}</td>
									<td>{r?.evidence ?? ''}</td>
									<td>
										{#if r}
											<a
												href={r.sourceUrl}
												target={r.sourceUrl.startsWith('http') ? '_blank' : undefined}
												rel={r.sourceUrl.startsWith('http') ? 'noopener noreferrer' : undefined}
												>{r.sourceLabel}</a
											>
										{/if}
									</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
			{:else}
				<div class="cards">
					{#each group.items as s (s.charity.id)}
						<SuggestionCard
							suggestion={s}
							kind={group.kind}
							{focus}
							{boroughName}
							{purpose}
							mapped={mappedId === `${group.kind}:${s.charity.id}`}
							{onShowOnMap}
						/>
					{/each}
				</div>
			{/if}
		{/if}
	</div>
</details>

<style>
	.group {
		border: 1px solid var(--line, #d5e5e1);
		border-radius: var(--radius-lg, 0.75rem);
		background: var(--surface, #f4fbf8);
	}
	summary {
		display: flex;
		align-items: baseline;
		gap: 0.4rem;
		padding: 0.6rem 0.8rem;
		cursor: pointer;
		list-style-position: inside;
	}
	.title {
		font-weight: 600;
	}
	.count {
		color: var(--mute, #5b736e);
	}
	.status {
		margin-left: auto;
		font-size: 0.72rem;
		font-weight: 600;
		padding: 0.05rem 0.45rem;
		border-radius: 999px;
		border: 1px solid;
	}
	.status.documented {
		color: #115e59;
		border-color: #99d6c9;
	}
	.status.calculated {
		color: #2f5577;
		border-color: #b3cbe3;
	}
	.status.inferred {
		color: #92400e;
		border-color: #e3b679;
		border-style: dashed;
	}
	.body {
		padding: 0 0.8rem 0.8rem;
		display: grid;
		gap: 0.45rem;
	}
	.description,
	.context,
	.order,
	.planned,
	.empty {
		margin: 0;
		font-size: 0.8rem;
		color: var(--ink-soft, #2f4f4a);
	}
	.order,
	.planned {
		color: var(--mute, #5b736e);
		font-size: 0.76rem;
	}
	.order {
		font-style: italic;
	}
	.empty {
		padding: 0.6rem;
		border: 1px dashed var(--line-strong, #b8d0ca);
		border-radius: var(--radius, 0.5rem);
		background: var(--surface-strong, #fff);
	}
	.tools {
		display: flex;
		gap: 0.6rem;
		align-items: center;
	}
	.link {
		font: inherit;
		font-size: 0.78rem;
		background: none;
		border: none;
		padding: 0;
		color: var(--accent-ink, #115e59);
		text-decoration: underline;
		text-underline-offset: 0.15em;
		cursor: pointer;
	}
	.cards {
		display: grid;
		gap: 0.5rem;
	}
	.table-wrap {
		overflow-x: auto;
	}
	table {
		border-collapse: collapse;
		width: 100%;
		font-size: 0.76rem;
		background: var(--surface-strong, #fff);
	}
	th,
	td {
		text-align: left;
		vertical-align: top;
		padding: 0.3rem 0.4rem;
		border-bottom: 1px solid var(--line, #d5e5e1);
	}
	thead th {
		color: var(--mute, #5b736e);
		font-weight: 600;
	}
	.num {
		text-align: right;
		font-variant-numeric: tabular-nums;
	}
	.visually-hidden {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip: rect(0 0 0 0);
		white-space: nowrap;
	}
</style>
