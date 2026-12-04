<script lang="ts">
	/**
	 * Network detail section: first-degree connections between this charity and the workspace's
	 * peers (shared trustees as counts only, common funders), plus second-degree connections.
	 * Graph or table view, and an optional line layer on the map. Real data: the Charity Commission
	 * register extract (shared trustees, counts only) and 360Giving grants in GrantNav (common funders).
	 */
	import { untrack } from 'svelte';
	import type { CharityRef, Provenance } from '#lib/place/types.js';
	import { place } from '#lib/place/state.svelte.js';
	import ProvenanceNote from '#lib/place/ui/ProvenanceNote.svelte';
	import {
		DEFAULT_WINDOW,
		METHOD_LABELS,
		PERIOD_OPTIONS,
		getNetwork,
		periodText,
		type EdgeStatus,
		type FunderWindow,
		type NetworkEdge,
		type NetworkResult
	} from './data.js';
	import {
		LOCATION_PROVENANCE,
		NO_DATA,
		OWNER,
		STATUS_DASH,
		STATUS_HELP,
		STATUS_LABELS,
		TYPE_COLORS,
		USED_STATUSES,
		buildNetworkLayers,
		countText,
		funderText,
		hasLatLng,
		nodeName,
		peerRows,
		secondDegreeRows,
		summaryText,
		unmappedCount
	} from './graph.js';
	import NetworkGraph from './NetworkGraph.svelte';

	let { charity }: { charity: CharityRef } = $props();

	const uid = $props.id();
	/** Grant period mirrored in the URL as `p.netperiod` (omitted at the five-year default). */
	const PERIOD_PARAM = 'netperiod';

	const period = $derived.by((): FunderWindow => {
		const v = place.params[PERIOD_PARAM];
		return PERIOD_OPTIONS.find((o) => o.value === v)?.value ?? DEFAULT_WINDOW;
	});
	const peers = $derived(place.context.peers.filter((p) => p.id !== charity.id));
	const refs = $derived(new Map([charity, ...peers].map((r) => [r.id, r])));
	const requestKey = $derived(
		`${charity.id}:${charity.number}|${peers.map((p) => `${p.id}:${p.number}`).join(',')}|${period}`
	);

	let result = $state<NetworkResult | null>(null);
	let loading = $state(true);
	let failed = $state(false);
	let view = $state<'graph' | 'table'>('graph');
	let showOnMap = $state(false);

	$effect(() => {
		void requestKey;
		let cancelled = false;
		untrack(() => {
			loading = true;
			failed = false;
			getNetwork(charity, peers, { window: period })
				.then((r) => {
					if (!cancelled) result = r;
				})
				.catch(() => {
					if (!cancelled) failed = true;
				})
				.finally(() => {
					if (!cancelled) loading = false;
				});
		});
		return () => {
			cancelled = true;
		};
	});

	/** Ignore a result left over from a previous charity while the next one loads. */
	const current = $derived(result && result.charityId === charity.id ? result : null);
	const rows = $derived(current ? peerRows(charity.id, current, peers) : []);
	const second = $derived(current ? secondDegreeRows(current, refs) : []);
	const firstCount = $derived(current ? current.nodes.filter((n) => n.degree === 1).length : 0);
	const canMap = $derived(hasLatLng(charity));
	const unmapped = $derived(current ? unmappedCount(charity.id, current, refs) : 0);
	const layers = $derived(current && showOnMap ? buildNetworkLayers(charity, current, refs) : []);
	const provenance = $derived<Provenance[]>(
		current ? (showOnMap ? [...current.provenance, LOCATION_PROVENANCE] : current.provenance) : []
	);

	let published = false;
	$effect(() => {
		const next = layers;
		untrack(() => {
			if (next.length) {
				place.setLayers(OWNER, next);
				published = true;
			} else if (published) {
				place.clearLayers(OWNER);
				published = false;
			}
		});
	});
	$effect(() => () => untrack(() => place.clearLayers(OWNER)));

	function setPeriod(value: string) {
		place.setParam(PERIOD_PARAM, value === DEFAULT_WINDOW ? null : value);
	}

	/** Name for one end of an edge: "this charity" for the centre, else the workspace or register name. */
	function endName(id: string): string {
		if (id === charity.id) return 'this charity';
		const node = current?.nodes.find((n) => n.id === id);
		return node ? nodeName(node, refs) : (refs.get(id)?.name ?? 'Unnamed charity');
	}
</script>

{#snippet status(s: EdgeStatus)}
	<span class="status" title={STATUS_HELP[s]}>
		<svg width="18" height="6" aria-hidden="true"
			><line
				x1="1"
				y1="3"
				x2="17"
				y2="3"
				stroke="currentColor"
				stroke-width="2"
				stroke-dasharray={STATUS_DASH[s] || undefined}
				stroke-linecap={s === 'inferred' ? 'round' : 'butt'}
			/></svg
		>{STATUS_LABELS[s]}
	</span>
{/snippet}

{#snippet funderList(edge: NetworkEdge)}
	{#if edge.funders?.length}
		<ul class="funders">
			{#each edge.funders as f (f.id)}
				<li>{funderText(f, endName(edge.source), endName(edge.target))}</li>
			{/each}
		</ul>
	{/if}
{/snippet}

{#snippet trusteeLine(edge: NetworkEdge)}
	<span class="count">{countText('shared_trustees', edge.count)}</span>
	{#if edge.method}<span class="method">{METHOD_LABELS[edge.method]}</span>{/if}
	{@render status(edge.status)}
	<span class="evidence">{edge.evidence}</span>
{/snippet}

{#snippet count(type: 'shared_trustees' | 'common_funders', n: number | null)}
	{#if n === null}
		<span class="nodata">{NO_DATA}</span>
	{:else}
		<span class="count" class:zero={n === 0}>{countText(type, n)}</span>
	{/if}
{/snippet}

<section class="network" aria-labelledby="{uid}-heading" aria-busy={loading}>
	<header class="head">
		<h3 id="{uid}-heading">Connections with peers</h3>
	</header>

	<p class="caveat" role="note">
		Connections are leads worth investigating further. They do not imply trust, endorsement, acquaintance or
		preferential access to funding.
	</p>

	{#if !peers.length}
		<p class="empty">Run a peer search to see how this charity connects with its peers.</p>
	{:else if failed}
		<p class="empty">Network data is not available right now. Try again later.</p>
	{:else if !current}
		<p class="empty">Loading connections…</p>
	{:else}
		<p class="muted small">
			Shared trustees are shown as counts only; trustee names and IDs are never shown. Trustee links describe
			current appointments in the Charity Commission register of {current.trusteesAsOf}, matched on the register's
			trustee ID or, with lower confidence, on trustee name. Common funders are organisations with 360Giving grants
			to both charities {periodText(current.period)}; funders that do not publish to 360Giving are not covered.
		</p>

		<div class="toolbar">
			<div class="seg" role="group" aria-label="Network view">
				<button type="button" class:on={view === 'graph'} aria-pressed={view === 'graph'} onclick={() => (view = 'graph')}
					>Graph</button
				>
				<button type="button" class:on={view === 'table'} aria-pressed={view === 'table'} onclick={() => (view = 'table')}
					>Table</button
				>
			</div>
			<label class="period">
				<span>Grant period</span>
				<select value={period} onchange={(e) => setPeriod(e.currentTarget.value)}>
					{#each PERIOD_OPTIONS as o (o.value)}
						<option value={o.value}>{o.label}</option>
					{/each}
				</select>
			</label>
			<label class="map-toggle" class:disabled={!canMap}>
				<input type="checkbox" bind:checked={showOnMap} disabled={!canMap} />
				Show on map
			</label>
		</div>

		{#if !canMap}
			<p class="muted small">This charity has no location, so its connections cannot be drawn on the map.</p>
		{:else if showOnMap}
			<p class="muted small map-note">
				Lines join registered addresses (Registered address, not a service location). Line width shows the count;
				second-degree connections are not drawn.
				{#if unmapped}
					{unmapped} directly connected {unmapped === 1 ? 'charity has' : 'charities have'} no location and
					{unmapped === 1 ? 'is' : 'are'} not drawn.
				{/if}
				{#if !place.enabled}Lines appear when Place layers are switched on for the map.{/if}
			</p>
		{/if}

		<p class="summary" aria-live="polite">{summaryText(current)}</p>
		{#if current.outsideDirect}
			<p class="muted small">
				This charity also shares trustees with {current.outsideDirect} other London
				{current.outsideDirect === 1 ? 'charity' : 'charities'} outside this peer set; they are not drawn.
			</p>
		{/if}

		{#if view === 'graph'}
			{#if firstCount}
				<NetworkGraph result={current} {refs} centreName={charity.name} />
			{:else}
				<p class="empty">
					No connections found with charities in this peer set. The table view shows which charities have no data.
				</p>
			{/if}
		{:else}
			<div class="table-wrap">
				<table>
					<caption>
						Direct connections with charities in this peer set, listed alphabetically. 0 means none found. No data
						means a source does not cover one of the two charities: for trustees, it is not a London charity in the
						register extract; for funders, 360Giving has no grant to it.
					</caption>
					<thead>
						<tr>
							<th scope="col">Charity</th>
							<th scope="col">Shared trustees</th>
							<th scope="col">Common funders</th>
							<th scope="col">Location</th>
						</tr>
					</thead>
					<tbody>
						{#each rows as row (row.id)}
							<tr>
								<th scope="row">
									{#if row.href}<a href={row.href} target="_blank" rel="noreferrer">{row.name}</a>{:else}{row.name}{/if}
									<span class="sub">#{row.number}</span>
								</th>
								<td>
									{#if row.trusteeEdges.length}
										{#each row.trusteeEdges as edge (edge.id)}
											<div class="line">{@render trusteeLine(edge)}</div>
										{/each}
									{:else}
										{@render count('shared_trustees', row.sharedTrustees)}
									{/if}
								</td>
								<td>
									{@render count('common_funders', row.commonFunders)}
									{#if row.funderEdge}
										{@render funderList(row.funderEdge)}
										{@render status(row.funderEdge.status)}
										<span class="evidence">{row.funderEdge.evidence}</span>
									{/if}
								</td>
								<td>
									{#if row.hasLocation}<span class="sub">Registered address, not a service location</span
										>{:else}<span class="nodata">{NO_DATA}</span>{/if}
								</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>

			{#if second.length}
				<div class="table-wrap">
					<table>
						<caption>
							Second-degree connections: charities linked to this charity through a directly connected charity.
							Outside the peer set, only shared trustees are followed.
							{#if current.outsideNotShown}
								{current.outsideNotShown} more {current.outsideNotShown === 1 ? 'charity' : 'charities'} outside this
								peer set {current.outsideNotShown === 1 ? 'is' : 'are'} connected this way and not listed.
							{/if}
						</caption>
						<thead>
							<tr>
								<th scope="col">Charity</th>
								<th scope="col">Connected through</th>
								<th scope="col">Relationship</th>
								<th scope="col">Status and evidence</th>
							</tr>
						</thead>
						<tbody>
							{#each second as row (row.edge.id)}
								<tr>
									<th scope="row">
										{row.name}
										{#if !row.inPeerSet}<span class="sub">Outside this peer set</span>{/if}
									</th>
									<td>{row.viaName}</td>
									<td>
										<span class="type-dot" style="--c: {TYPE_COLORS[row.edge.type]}" aria-hidden="true"></span>
										{countText(row.edge.type, row.edge.count)}
										{#if row.edge.method}<span class="method">{METHOD_LABELS[row.edge.method]}</span>{/if}
										{@render funderList(row.edge)}
									</td>
									<td>
										{@render status(row.edge.status)}
										<span class="evidence">{row.edge.evidence}</span>
									</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
			{/if}
		{/if}

		<div class="statuses">
			<span class="label" id="{uid}-status">Status</span>
			<dl aria-labelledby="{uid}-status">
				{#each USED_STATUSES as s (s)}
					<div>
						<dt>{@render status(s)}</dt>
						<dd>{STATUS_HELP[s]}</dd>
					</div>
				{/each}
			</dl>
		</div>
	{/if}

	{#if provenance.length}<ProvenanceNote {provenance} />{/if}
</section>

<style>
	.network {
		display: grid;
		gap: 0.65rem;
		color: var(--ink, #0f2f2c);
	}

	.head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
	}

	h3 {
		font-size: 1.05rem;
	}

	.caveat {
		margin: 0;
		padding: 0.55rem 0.75rem;
		border-left: 3px solid var(--accent, #0f766e);
		border-radius: 0 var(--radius, 0.5rem) var(--radius, 0.5rem) 0;
		background: var(--panel, #edf7f3);
		font-size: 0.85rem;
		font-weight: 600;
		color: var(--ink-soft, #2f4f4a);
	}

	.muted {
		margin: 0;
		color: var(--mute, #5b736e);
	}

	.small {
		font-size: 0.8rem;
	}

	.empty {
		margin: 0;
		padding: 0.75rem;
		border: 1px dashed var(--line-strong, #b8d0ca);
		border-radius: var(--radius, 0.5rem);
		color: var(--mute, #5b736e);
		font-size: 0.85rem;
		text-align: center;
	}

	.summary {
		margin: 0;
		font-size: 0.875rem;
		color: var(--ink-soft, #2f4f4a);
	}

	.toolbar {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem 0.85rem;
	}

	.seg {
		display: inline-grid;
		grid-auto-flow: column;
		gap: 0.2rem;
		padding: 0.2rem;
		border-radius: 999px;
		background: rgba(255, 255, 255, 0.7);
		border: 1px solid var(--line, #d5e5e1);
	}

	.seg button,
	.seg button:hover:not(:disabled) {
		border: 0;
		border-radius: 999px;
		padding: 0.3rem 0.8rem;
		font-size: 0.75rem;
		font-weight: 700;
		background: transparent;
		color: var(--mute, #5b736e);
	}

	.seg button:hover:not(:disabled) {
		color: var(--ink, #0f2f2c);
		background: rgba(15, 118, 110, 0.08);
	}

	.seg button.on,
	.seg button.on:hover:not(:disabled) {
		background: var(--accent, #0f766e);
		color: #fff;
	}

	.period {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		font-size: 0.78rem;
		font-weight: 600;
		color: var(--ink-soft, #2f4f4a);
	}

	.period select {
		width: auto;
		padding: 0.25rem 0.45rem;
		font-size: 0.8rem;
	}

	.map-toggle {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		font-size: 0.8rem;
		font-weight: 600;
		color: var(--ink-soft, #2f4f4a);
		cursor: pointer;
	}

	.map-toggle.disabled {
		color: var(--mute, #5b736e);
		cursor: not-allowed;
	}

	.table-wrap {
		overflow-x: auto;
		border: 1px solid var(--line, #d5e5e1);
		border-radius: var(--radius, 0.5rem);
		background: var(--surface-strong, #fff);
	}

	table {
		width: 100%;
		border-collapse: collapse;
		font-size: 0.8rem;
	}

	caption {
		caption-side: top;
		padding: 0.55rem 0.7rem;
		text-align: left;
		font-size: 0.75rem;
		color: var(--mute, #5b736e);
	}

	th,
	td {
		padding: 0.45rem 0.7rem;
		border-top: 1px solid var(--line, #d5e5e1);
		text-align: left;
		vertical-align: top;
	}

	thead th {
		font-size: 0.68rem;
		font-weight: 700;
		letter-spacing: 0.04em;
		text-transform: uppercase;
		color: var(--mute, #5b736e);
		background: var(--surface, #f4fbf8);
	}

	tbody th {
		font-weight: 600;
		min-width: 8rem;
	}

	td {
		min-width: 7rem;
	}

	td > span,
	tbody th > span {
		display: block;
	}

	.sub {
		font-size: 0.72rem;
		font-weight: 500;
		color: var(--mute, #5b736e);
	}

	.count {
		font-weight: 600;
	}

	.count.zero {
		font-weight: 500;
		color: var(--ink-soft, #2f4f4a);
	}

	.nodata {
		font-style: italic;
		color: var(--mute, #5b736e);
	}

	.funders {
		margin: 0.15rem 0 0;
		padding-left: 1rem;
		font-size: 0.75rem;
		color: var(--ink-soft, #2f4f4a);
	}

	.method {
		font-size: 0.72rem;
		color: var(--ink-soft, #2f4f4a);
	}

	.line + .line {
		margin-top: 0.4rem;
	}

	.line > span {
		display: block;
	}

	.evidence {
		font-size: 0.72rem;
		color: var(--mute, #5b736e);
	}

	.status {
		display: inline-flex !important;
		align-items: center;
		gap: 0.3rem;
		margin-top: 0.15rem;
		font-size: 0.72rem;
		font-weight: 700;
		color: var(--ink-soft, #2f4f4a);
	}

	.type-dot {
		display: inline-block !important;
		width: 0.55rem;
		height: 0.55rem;
		margin-right: 0.25rem;
		border-radius: 999px;
		background: var(--c);
	}

	.statuses,
	.statuses dl {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.35rem 1rem;
		margin: 0;
		font-size: 0.75rem;
	}

	.statuses dl div {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
	}

	.statuses .label {
		font-size: 0.68rem;
		font-weight: 700;
		letter-spacing: 0.04em;
		text-transform: uppercase;
		color: var(--mute, #5b736e);
	}

	.statuses dt,
	.statuses dd {
		margin: 0;
	}

	.statuses .status {
		margin: 0;
	}

	.statuses dd {
		color: var(--mute, #5b736e);
	}
</style>
