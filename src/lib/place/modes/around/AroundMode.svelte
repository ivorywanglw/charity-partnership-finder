<script lang="ts">
	/**
	 * "Around me": charities (registered addresses), community assets and Open Sessions services
	 * near the workspace's location. Publishes clustered point layers as owner `around` and
	 * clears them when the mode unmounts. Every map view has a table alternative.
	 */
	import { onDestroy, untrack } from 'svelte';
	import { place } from '#lib/place/state.svelte.js';
	import IllustrativeBadge from '#lib/place/ui/IllustrativeBadge.svelte';
	import ProvenanceNote from '#lib/place/ui/ProvenanceNote.svelte';
	import {
		buildLayers,
		countByType,
		filterByText,
		filterItems,
		formatKm,
		GROUPS,
		OWNER,
		RADIUS_PARAM,
		radiusOptions,
		REGISTERED_ADDRESS_CAVEAT,
		resolveCentre,
		resolveRadiusKm,
		sortItems,
		TYPE_BY_ID,
		typesInGroup,
		type AroundGroup,
		type AroundItem,
		type SortKey,
		type SortDir
	} from './logic.js';
	import {
		fetchCharitiesNear,
		fetchCommunityAssetsNear,
		fetchServicesNear,
		ILLUSTRATIVE_ASSETS,
		ILLUSTRATIVE_LOCAL_CHARITIES,
		ILLUSTRATIVE_SERVICES,
		registeredAddressProvenance,
		type AroundResult,
		type CharitiesResult
	} from './data.js';

	const PAGE = 100;
	const nf = new Intl.NumberFormat('en-GB');

	const centre = $derived(resolveCentre(place.context));
	const radiusKm = $derived(resolveRadiusKm(place.params[RADIUS_PARAM], place.context.radiusKm));
	const chips = $derived(radiusOptions(place.context.radiusKm));

	let charities = $state.raw<CharitiesResult | null>(null);
	let assets = $state.raw<AroundResult | null>(null);
	let services = $state.raw<AroundResult | null>(null);
	let failed = $state<Record<AroundGroup, boolean>>({
		charities: false,
		assets: false,
		services: false
	});
	let loading = $state(true);

	let groupOn = $state<Record<AroundGroup, boolean>>({
		charities: true,
		assets: true,
		services: true
	});
	let hiddenTypes = $state<string[]>([]);
	let text = $state('');
	let showTable = $state(false);
	let sortKey = $state<SortKey>('distance');
	let sortDir = $state<SortDir>('asc');
	let rowLimit = $state(PAGE);

	$effect(() => {
		const query = { centre: { lat: centre.lat, lng: centre.lng }, radiusKm };
		const known = {
			focus: $state.snapshot(place.context.focus),
			peers: $state.snapshot(place.context.peers)
		};
		let cancelled = false;
		loading = true;
		Promise.allSettled([
			fetchCharitiesNear(query, known),
			fetchCommunityAssetsNear(query),
			fetchServicesNear(query)
		]).then(([c, a, s]) => {
			if (cancelled) return;
			charities = c.status === 'fulfilled' ? c.value : null;
			assets = a.status === 'fulfilled' ? a.value : null;
			services = s.status === 'fulfilled' ? s.value : null;
			failed = {
				charities: c.status === 'rejected',
				assets: a.status === 'rejected',
				services: s.status === 'rejected'
			};
			loading = false;
		});
		return () => {
			cancelled = true;
		};
	});

	const results = $derived<Record<AroundGroup, AroundResult | null>>({
		charities,
		assets,
		services
	});
	const allItems = $derived<AroundItem[]>([
		...(charities?.items ?? []),
		...(assets?.items ?? []),
		...(services?.items ?? [])
	]);
	/** Counts next to each type checkbox: radius and text filter only. */
	const typeCounts = $derived(countByType(filterByText(allItems, text)));
	const visible = $derived(filterItems(allItems, { groups: groupOn, hiddenTypes, text }));
	const shownByGroup = $derived(
		Object.fromEntries(
			GROUPS.map((g) => [g.id, visible.filter((i) => i.group === g.id).length])
		) as Record<AroundGroup, number>
	);
	const rows = $derived(sortItems(visible, sortKey, sortDir));
	const hasWorkspaceCharities = $derived(!!place.context.focus || place.context.peers.length > 0);

	const provenanceByGroup = $derived({
		charities: charities?.provenance ?? [
			registeredAddressProvenance(),
			ILLUSTRATIVE_LOCAL_CHARITIES
		],
		assets: [ILLUSTRATIVE_ASSETS],
		services: [ILLUSTRATIVE_SERVICES]
	});

	$effect(() => {
		const layers = buildLayers({
			centre: { lat: centre.lat, lng: centre.lng },
			radiusKm,
			items: visible,
			provenance: {
				registered: provenanceByGroup.charities[0],
				localCharities: ILLUSTRATIVE_LOCAL_CHARITIES,
				assets: ILLUSTRATIVE_ASSETS,
				services: ILLUSTRATIVE_SERVICES
			}
		});
		untrack(() => place.setLayers(OWNER, layers));
	});

	onDestroy(() => place.clearLayers(OWNER));

	function groupCountText(g: AroundGroup): string {
		if (failed[g]) return 'No data';
		if (!results[g]) return loading ? 'Loading' : 'No data';
		if (!groupOn[g]) return 'Hidden';
		return `${nf.format(shownByGroup[g])} shown`;
	}

	function pickRadius(km: number, fromWorkspace: boolean) {
		place.setParam(RADIUS_PARAM, fromWorkspace ? null : String(km));
		rowLimit = PAGE;
	}

	function toggleType(id: string) {
		hiddenTypes = hiddenTypes.includes(id)
			? hiddenTypes.filter((t) => t !== id)
			: [...hiddenTypes, id];
	}

	function sortBy(key: SortKey) {
		if (sortKey === key) sortDir = sortDir === 'asc' ? 'desc' : 'asc';
		else {
			sortKey = key;
			sortDir = 'asc';
		}
	}

	const ariaSort = (key: SortKey) =>
		sortKey === key ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none';

	function locationNote(i: AroundItem): string {
		if (i.locationKind === 'registered_address') return REGISTERED_ADDRESS_CAVEAT;
		if (i.locationKind === 'service_location')
			return `Service location · run by: ${i.operator ?? 'No data'}`;
		return `Run by: ${i.operator ?? 'No data'}`;
	}

	const columns: { key: SortKey; label: string }[] = [
		{ key: 'name', label: 'Name' },
		{ key: 'type', label: 'Type' },
		{ key: 'distance', label: 'Distance' },
		{ key: 'source', label: 'Source' }
	];
</script>

<section class="around" aria-labelledby="around-title">
	<header class="head">
		<div>
			<p class="kicker">Around me</p>
			<h2 id="around-title">Near {centre.label}</h2>
		</div>
		<IllustrativeBadge />
	</header>

	<p class="muted note">
		{#if centre.source === 'origin'}
			Centred on your search location.
		{:else if centre.source === 'focus'}
			Centred on your charity's registered address. Search a postcode in the workspace to centre
			elsewhere.
		{:else}
			No location set, so this view is centred on central London. Search a postcode or pick a
			charity in the workspace to centre it.
		{/if}
		Your charity and matched peers are real; everything else here is illustrative.
	</p>

	<div class="radius" role="group" aria-label="Radius">
		{#each chips as opt (opt.km)}
			<button
				type="button"
				class="chip"
				aria-pressed={Math.abs(opt.km - radiusKm) < 0.01}
				onclick={() => pickRadius(opt.km, opt.fromWorkspace)}
			>
				Within {opt.label}{#if opt.fromWorkspace}<span class="chip-note">
						{' · workspace'}
					</span>{/if}
			</button>
		{/each}
	</div>

	<label class="field filter">
		Filter by name, type or operator
		<input type="search" bind:value={text} placeholder="For example: library, swimming" />
	</label>

	<dl class="summary" aria-live="polite">
		{#each GROUPS as g (g.id)}
			<div>
				<dt>{g.label}</dt>
				<dd>{groupCountText(g.id)}</dd>
			</div>
		{/each}
	</dl>

	{#each GROUPS as g (g.id)}
		{@const result = results[g.id]}
		<fieldset class="group" disabled={!groupOn[g.id]}>
			<legend>
				<label class="group-toggle">
					<input type="checkbox" bind:checked={groupOn[g.id]} />
					<span>{g.label}</span>
				</label>
				{#if g.id !== 'charities'}<IllustrativeBadge compact />{/if}
			</legend>
			<p class="caveat">{g.caveat}.</p>

			<ul class="types">
				{#each typesInGroup(g.id) as t (t.id)}
					<li>
						<label>
							<input
								type="checkbox"
								checked={!hiddenTypes.includes(t.id)}
								onchange={() => toggleType(t.id)}
							/>
							<span
								class="swatch"
								class:service={g.id === 'services'}
								class:registered={g.id === 'charities'}
								style:--c={t.color}
								aria-hidden="true"
							></span>
							<span class="type-label">{t.label}</span>
							{#if t.id === 'local_charity'}<IllustrativeBadge compact />{/if}
						</label>
						<span class="n">
							{failed[g.id] || !result ? 'No data' : nf.format(typeCounts[t.id] ?? 0)}
						</span>
					</li>
				{/each}
			</ul>

			{#if result?.truncated}
				<p class="muted small">
					Showing the nearest {nf.format(result.items.length)} of {nf.format(result.total)}. Choose
					a smaller radius to see all.
				</p>
			{/if}

			{#if g.id === 'charities'}
				{#if !hasWorkspaceCharities}
					<p class="muted small">
						Search for a charity in the workspace to see it and its matched peers here.
					</p>
				{/if}
				{#if charities?.outsideRadius}
					<p class="muted small">
						{nf.format(charities.outsideRadius)} of your workspace charities {charities.outsideRadius ===
						1
							? 'has a'
							: 'have'} registered address outside this radius.
					</p>
				{/if}
				{#if charities?.unmapped}
					<p class="muted small">
						{nf.format(charities.unmapped)} of your workspace charities {charities.unmapped === 1
							? 'has'
							: 'have'} no mappable registered address (No data).
					</p>
				{/if}
			{/if}

			{#if g.id === 'services' && services && !failed.services && services.total === 0}
				<p class="muted small">
					No services found within {formatKm(radiusKm)}. A gap in the directory is not the same as a
					gap in provision, so this is worth investigating further.
				</p>
			{/if}

			{#if failed[g.id]}
				<p class="error small">Could not load {g.label.toLowerCase()}. Counts show No data.</p>
			{/if}

			<ProvenanceNote provenance={provenanceByGroup[g.id]} />
		</fieldset>
	{/each}

	<div class="table-toggle">
		<button
			type="button"
			class="secondary"
			aria-expanded={showTable}
			aria-controls="around-table"
			onclick={() => (showTable = !showTable)}
		>
			{showTable ? 'Hide table' : 'Show as table'}
		</button>
	</div>

	{#if showTable}
		<div class="table-wrap" id="around-table">
			<table>
				<caption>
					Places within {formatKm(radiusKm)} of {centre.label}: {nf.format(rows.length)}
					{rows.length === 1 ? 'row' : 'rows'}. Illustrative rows are marked.
				</caption>
				<thead>
					<tr>
						{#each columns as col (col.key)}
							<th scope="col" aria-sort={ariaSort(col.key)}>
								<button type="button" class="sort" onclick={() => sortBy(col.key)}>
									{col.label}
									<span aria-hidden="true">
										{sortKey === col.key ? (sortDir === 'asc' ? '↑' : '↓') : ''}
									</span>
								</button>
							</th>
						{/each}
					</tr>
				</thead>
				<tbody>
					{#each rows.slice(0, rowLimit) as row (row.id)}
						<tr>
							<td>
								{#if row.href}
									<a href={row.href} target="_blank" rel="noopener noreferrer">{row.name}</a>
								{:else}
									{row.name}
								{/if}
							</td>
							<td>
								{TYPE_BY_ID[row.type]?.label ?? row.type}
								<small>{locationNote(row)}</small>
							</td>
							<td class="num">{formatKm(row.distanceKm)}</td>
							<td>
								{row.sourceLabel}
								{#if row.illustrative}<IllustrativeBadge compact />{/if}
							</td>
						</tr>
					{:else}
						<tr><td colspan="4" class="muted">Nothing matches these filters.</td></tr>
					{/each}
				</tbody>
			</table>
			{#if rows.length > rowLimit}
				<button type="button" class="secondary more" onclick={() => (rowLimit += PAGE)}>
					Show {Math.min(PAGE, rows.length - rowLimit)} more ({nf.format(rows.length - rowLimit)} not
					shown)
				</button>
			{/if}
		</div>
	{/if}
</section>

<style>
	.around {
		display: grid;
		gap: 0.75rem;
		font-size: 0.875rem;
		color: var(--ink);
	}

	.head {
		display: flex;
		justify-content: space-between;
		align-items: start;
		gap: 0.6rem;
		flex-wrap: wrap;
	}

	.kicker {
		margin: 0;
		font-size: 0.68rem;
		font-weight: 700;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--accent-ink);
	}

	h2 {
		font-size: 1.2rem;
		margin: 0.15rem 0 0;
		overflow-wrap: anywhere;
	}

	.note {
		margin: 0;
		font-size: 0.8rem;
	}

	.small {
		margin: 0;
		font-size: 0.78rem;
	}

	.radius {
		display: flex;
		flex-wrap: wrap;
		gap: 0.35rem;
	}

	.chip {
		padding: 0.25rem 0.65rem;
		border-radius: 999px;
		border: 1px solid var(--line-strong);
		background: var(--surface-strong);
		color: var(--ink-soft);
		font-size: 0.78rem;
		font-weight: 600;
	}

	.chip:hover:not(:disabled) {
		background: var(--panel);
		color: var(--ink);
	}

	.chip[aria-pressed='true'] {
		background: var(--accent-soft);
		border-color: #99f6e4;
		color: var(--accent-ink);
	}

	.chip-note {
		font-weight: 500;
	}

	.filter {
		margin: 0;
	}

	.summary {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 0.4rem;
		margin: 0;
	}

	.summary div {
		padding: 0.45rem 0.55rem;
		border: 1px solid var(--line);
		border-radius: var(--radius);
		background: var(--surface);
	}

	.summary dt {
		font-size: 0.68rem;
		font-weight: 700;
		letter-spacing: 0.04em;
		text-transform: uppercase;
		color: var(--mute);
	}

	.summary dd {
		margin: 0.1rem 0 0;
		font-weight: 600;
		font-variant-numeric: tabular-nums;
	}

	.group {
		margin: 0;
		padding: 0.6rem 0.75rem 0.7rem;
		border: 1px solid var(--line);
		border-radius: var(--radius-lg);
		background: var(--surface-strong);
		display: grid;
		gap: 0.45rem;
		min-width: 0;
	}

	.group legend {
		display: flex;
		align-items: center;
		gap: 0.45rem;
		padding: 0 0.3rem;
		margin-left: -0.3rem;
	}

	.group-toggle {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		font-weight: 700;
		cursor: pointer;
	}

	.caveat {
		margin: 0;
		font-size: 0.78rem;
		color: var(--ink-soft);
	}

	.types {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: 0.15rem;
	}

	.types li {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 0.5rem;
	}

	.types label {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		min-width: 0;
		cursor: pointer;
	}

	.group:disabled .types,
	.group:disabled .caveat {
		opacity: 0.5;
	}

	.swatch {
		flex: none;
		width: 0.7rem;
		height: 0.7rem;
		border-radius: 50%;
		background: var(--c);
		border: 1.5px solid #fff;
		box-shadow: 0 0 0 1px var(--c);
	}

	/* Service locations: a square marker, distinct from round registered addresses. */
	.swatch.service {
		border-radius: 0.15rem;
	}

	/* Registered addresses: hollow ring, a reminder that this is not where services happen. */
	.swatch.registered {
		background: #fff;
		border: 2.5px solid var(--c);
		box-shadow: none;
	}

	.n {
		font-variant-numeric: tabular-nums;
		color: var(--mute);
		font-size: 0.8rem;
	}

	.error {
		color: var(--danger);
	}

	.table-toggle {
		display: flex;
	}

	.table-wrap {
		overflow-x: auto;
		border: 1px solid var(--line);
		border-radius: var(--radius-lg);
		background: var(--surface-strong);
	}

	table {
		width: 100%;
		border-collapse: collapse;
		font-size: 0.8rem;
	}

	caption {
		text-align: left;
		padding: 0.55rem 0.7rem;
		color: var(--mute);
		font-size: 0.78rem;
	}

	th,
	td {
		text-align: left;
		padding: 0.4rem 0.7rem;
		border-top: 1px solid var(--line);
		vertical-align: top;
	}

	th {
		background: var(--panel);
		padding: 0;
	}

	td small {
		display: block;
		color: var(--mute);
		font-size: 0.72rem;
	}

	td.num {
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}

	.sort {
		width: 100%;
		text-align: left;
		background: transparent;
		color: var(--ink-soft);
		border: none;
		border-radius: 0;
		padding: 0.45rem 0.7rem;
		font-size: 0.72rem;
		font-weight: 700;
		letter-spacing: 0.04em;
		text-transform: uppercase;
	}

	.sort:hover:not(:disabled) {
		background: var(--accent-soft);
		color: var(--accent-ink);
	}

	.more {
		margin: 0.55rem 0.7rem 0.7rem;
	}
</style>
