<script lang="ts">
	/**
	 * Reusable table of Place data sources: source, publisher, use, resolution, licence and
	 * attribution, evidence type and status. Stacks into labelled cards on narrow screens.
	 */
	import ProvenanceNote from '#lib/place/ui/ProvenanceNote.svelte';
	import {
		EVIDENCE_LABELS,
		STATUS_LABELS,
		licenceLabel,
		licenceUrl,
		type PlaceSource
	} from './data.js';

	let {
		sources,
		caption = 'Place data sources and licences',
		showCaption = false
	}: { sources: PlaceSource[]; caption?: string; showCaption?: boolean } = $props();

	const statusHint: Record<PlaceSource['status'], string> = {
		live: 'Real data is exported for Place and shown today.',
		internal: 'Used for internal analysis only: never shown as a layer or republished.',
		planned: 'In the Place plan, with no data exported yet.'
	};
</script>

<div class="sources-table">
	<!-- Explicit roles keep table semantics for screen readers when narrow screens restyle rows as cards. -->
	<!-- svelte-ignore a11y_no_redundant_roles -->
	<table role="table">
		<caption class:hidden-caption={!showCaption}>{caption}</caption>
		<colgroup>
			<col class="w-source" />
			<col class="w-publisher" />
			<col class="w-used" />
			<col class="w-resolution" />
			<col class="w-licence" />
			<col class="w-evidence" />
			<col class="w-status" />
		</colgroup>
		<thead role="rowgroup">
			<tr role="row">
				<th scope="col" role="columnheader">Source</th>
				<th scope="col" role="columnheader">Publisher</th>
				<th scope="col" role="columnheader">Used for</th>
				<th scope="col" role="columnheader">Resolution</th>
				<th scope="col" role="columnheader">Licence and attribution</th>
				<th scope="col" role="columnheader">Evidence type</th>
				<th scope="col" role="columnheader">Status</th>
			</tr>
		</thead>
		<tbody role="rowgroup">
			{#each sources as s (s.id)}
				<tr role="row" class:not-open={!s.redistributable}>
					<th scope="row" role="rowheader" data-label="Source">
						<span class="cell">
							{#if s.url}
								<a href={s.url} target="_blank" rel="noopener noreferrer">{s.name}</a>
							{:else}
								{s.name}
							{/if}
							{#if s.usedIn.length}
								<span class="sub">In Place: {s.usedIn.join(', ')}</span>
							{/if}
							{#if s.layers?.length}
								<span class="sub">Layers: {s.layers.join(', ')}</span>
							{/if}
							{#if s.provenance?.length}
								<span class="prov"><ProvenanceNote provenance={s.provenance} /></span>
							{/if}
						</span>
					</th>
					<td role="cell" data-label="Publisher"><span class="cell">{s.publisher}</span></td>
					<td role="cell" data-label="Used for"><span class="cell">{s.usedFor}</span></td>
					<td role="cell" data-label="Resolution"><span class="cell">{s.resolution}</span></td>
					<td role="cell" data-label="Licence and attribution">
						<span class="cell">
							<span class="licence">
								{#each s.licences as licence, i (licence.id)}
									{@const href = licenceUrl(licence)}
									{#if i > 0}<span class="sep">, </span>{/if}
									{#if href}
										<a {href} target="_blank" rel="noopener noreferrer">{licenceLabel(licence.id)}</a>
									{:else}
										{licenceLabel(licence.id)}
									{/if}
								{/each}
							</span>
							{#if !s.redistributable}
								<span class="flag">Internal analysis only</span>
							{/if}
							{#if s.licenceTerms}<span class="sub">{s.licenceTerms}</span>{/if}
							<span class="attribution">{s.attribution}</span>
						</span>
					</td>
					<td role="cell" data-label="Evidence type">
						<span class="cell">
							{s.evidenceTypes.map((e) => EVIDENCE_LABELS[e] ?? e).join(', ')}
							{#if s.evidenceNote}<span class="sub">{s.evidenceNote}</span>{/if}
						</span>
					</td>
					<td role="cell" data-label="Status">
						<span class="cell">
							<span class="status status-{s.status}" title={statusHint[s.status]}>{STATUS_LABELS[s.status]}</span>
							{#if s.asOf}<span class="sub">Data dated {s.asOf}</span>{/if}
						</span>
					</td>
				</tr>
			{:else}
				<tr role="row">
					<td role="cell" class="empty" colspan="7">No sources match this filter.</td>
				</tr>
			{/each}
		</tbody>
	</table>
</div>

<style>
	.sources-table {
		border: 1px solid var(--line, #d5e5e1);
		border-radius: var(--radius, 0.5rem);
		background: var(--surface-strong, #fff);
		overflow: hidden;
	}

	table {
		width: 100%;
		border-collapse: collapse;
		font-size: 0.84rem;
		line-height: 1.45;
		color: var(--ink-soft, #2f4f4a);
	}

	.w-source {
		width: 16%;
	}
	.w-publisher {
		width: 12%;
	}
	.w-used {
		width: 24%;
	}
	.w-resolution {
		width: 10%;
	}
	.w-licence {
		width: 20%;
	}
	.w-evidence {
		width: 10%;
	}
	.w-status {
		width: 8%;
	}

	caption {
		text-align: left;
		padding: 0.7rem 0.85rem 0.2rem;
		font-weight: 600;
		color: var(--ink, #0f2f2c);
	}

	.hidden-caption {
		position: absolute;
		width: 1px;
		height: 1px;
		padding: 0;
		margin: -1px;
		overflow: hidden;
		clip: rect(0 0 0 0);
		white-space: nowrap;
		border: 0;
	}

	thead th {
		text-align: left;
		font-size: 0.68rem;
		font-weight: 700;
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--mute, #5b736e);
		background: var(--panel, #edf7f3);
		padding: 0.55rem 0.7rem;
		border-bottom: 1px solid var(--line-strong, #b8d0ca);
		white-space: nowrap;
	}

	tbody th,
	tbody td {
		text-align: left;
		vertical-align: top;
		padding: 0.65rem 0.7rem;
		border-bottom: 1px solid var(--line, #d5e5e1);
	}

	tbody tr:last-child > * {
		border-bottom: none;
	}

	tbody th {
		font-weight: 600;
		color: var(--ink, #0f2f2c);
	}

	tbody tr:nth-child(even) {
		background: #fbfefd;
	}

	tbody tr.not-open {
		background: var(--focus-soft, #fff7ed);
	}

	.cell {
		display: grid;
		gap: 0.25rem;
		justify-items: start;
	}

	.sub,
	.attribution {
		font-size: 0.76rem;
		font-weight: 400;
		color: var(--mute, #5b736e);
	}

	.attribution {
		font-style: italic;
	}

	.licence {
		font-weight: 600;
		color: var(--ink, #0f2f2c);
	}

	.prov {
		font-weight: 400;
	}

	.flag {
		display: inline-flex;
		padding: 0.05rem 0.4rem;
		border-radius: 0.3rem;
		border: 1px solid #fed7aa;
		background: #ffedd5;
		color: #9a3412;
		font-size: 0.7rem;
		font-weight: 700;
	}

	.status {
		display: inline-flex;
		align-items: center;
		padding: 0.1rem 0.5rem;
		border-radius: 999px;
		font-size: 0.72rem;
		font-weight: 700;
		white-space: nowrap;
		border: 1px solid transparent;
	}

	.status-live {
		background: var(--accent-soft, #ccfbf1);
		border-color: #99f6e4;
		color: var(--accent-ink, #115e59);
	}

	/* Same orange as the "Internal analysis only" flag. */
	.status-internal {
		background: #ffedd5;
		border-color: #fed7aa;
		color: #9a3412;
	}

	.status-planned {
		background: #f1f5f9;
		border-color: #cbd5e1;
		color: #475569;
	}

	.empty {
		text-align: center;
		color: var(--mute, #5b736e);
		padding: 1.2rem;
	}

	@media (max-width: 860px) {
		colgroup {
			display: none;
		}

		thead {
			position: absolute;
			width: 1px;
			height: 1px;
			overflow: hidden;
			clip: rect(0 0 0 0);
		}

		table,
		tbody,
		tr,
		tbody th,
		tbody td {
			display: block;
		}

		tbody tr {
			padding: 0.55rem 0.75rem;
			border-bottom: 1px solid var(--line, #d5e5e1);
		}

		tbody tr:last-child {
			border-bottom: none;
		}

		tbody th,
		tbody td {
			display: grid;
			grid-template-columns: 7.5rem minmax(0, 1fr);
			gap: 0.6rem;
			padding: 0.3rem 0;
			border-bottom: none;
			min-width: 0;
		}

		tbody th::before,
		tbody td::before {
			content: attr(data-label);
			font-size: 0.66rem;
			font-weight: 700;
			letter-spacing: 0.05em;
			text-transform: uppercase;
			color: var(--mute, #5b736e);
			padding-top: 0.15rem;
		}

		td.empty {
			display: block;
		}

		td.empty::before {
			content: none;
		}
	}

	@media (max-width: 420px) {
		tbody th,
		tbody td {
			grid-template-columns: minmax(0, 1fr);
			gap: 0.1rem;
		}
	}
</style>
