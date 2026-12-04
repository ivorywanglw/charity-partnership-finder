<script lang="ts">
	/**
	 * "Where they work": activity tags, declared areas of operation (with a map layer and a
	 * table alternative) and listed services for one charity. ILLUSTRATIVE data from data.ts.
	 */
	import { untrack } from 'svelte';
	import { place } from '#lib/place/state.svelte.js';
	import { publishedLayers } from '#lib/place/registry.js';
	import type { CharityRef } from '#lib/place/types.js';
	import IllustrativeBadge from '#lib/place/ui/IllustrativeBadge.svelte';
	import ProvenanceNote from '#lib/place/ui/ProvenanceNote.svelte';
	import { getPlaceProfile } from './data.js';
	import {
		BOROUGH_BOUNDARY_ID,
		NO_DATA,
		OWNER,
		REGISTERED_ADDRESS_LABEL,
		areaRows,
		buildAreasLayer,
		coverage,
		summariseSchedule,
		type PlaceProfile
	} from './profile.js';

	let { charity }: { charity: CharityRef } = $props();

	const uid = $props.id();
	const boundary = publishedLayers.find((e) => e.id === BOROUGH_BOUNDARY_ID);

	let profile = $state<PlaceProfile | null>(null);
	let failed = $state(false);
	let showOnMap = $state(false);
	let showTable = $state(false);

	$effect(() => {
		const current = charity;
		let cancelled = false;
		profile = null;
		failed = false;
		getPlaceProfile(current).then(
			(p) => {
				if (!cancelled) profile = p;
			},
			() => {
				if (!cancelled) failed = true;
			}
		);
		return () => {
			cancelled = true;
		};
	});

	const areas = $derived(profile?.areas.value ?? null);
	const rows = $derived(areas ? areaRows(areas) : []);
	const cover = $derived(areas ? coverage(areas) : null);
	const areasLayer = $derived(
		profile && areas && boundary
			? buildAreasLayer(areas, boundary, {
					provenance: profile.areas.provenance,
					illustrative: profile.areas.illustrative,
					title: `Declared areas of operation: ${charity.name}`
				})
			: null
	);
	const illustrative = $derived(
		!!profile && (profile.tags.illustrative || profile.areas.illustrative || profile.services.illustrative)
	);

	// Publish the areas layer while the toggle is on. The teardown clears it when the toggle
	// goes off, before a republish (new charity) and when this section unmounts.
	$effect(() => {
		if (!showOnMap || !areasLayer) return;
		const layer = areasLayer;
		untrack(() => place.setLayers(OWNER, [layer]));
		return () => untrack(() => place.clearLayers(OWNER));
	});
</script>

<div class="place-profile">
	<div class="pp-lede">
		<p class="muted">What {charity.name} does, where it says it works and the services it lists.</p>
		{#if illustrative}<IllustrativeBadge />{/if}
	</div>

	{#if failed}
		<p class="error" role="alert">This profile could not be loaded. Try again later.</p>
	{:else if !profile}
		<p class="muted" aria-live="polite">Loading profile…</p>
	{:else}
		<section class="pp-block" aria-labelledby="{uid}-activity">
			<h4 id="{uid}-activity">Activity</h4>
			{#if profile.tags.value === null}
				<p class="no-data">{NO_DATA}</p>
			{:else if profile.tags.value.length === 0}
				<p class="muted">No activity tags recorded.</p>
			{:else}
				<ul class="chips" aria-label="Activity tags">
					{#each profile.tags.value as tag (tag.code)}
						<li class="tag">{tag.label}</li>
					{/each}
				</ul>
			{/if}
			<ProvenanceNote provenance={profile.tags.provenance} />
		</section>

		<section class="pp-block" aria-labelledby="{uid}-areas">
			<h4 id="{uid}-areas">Declared areas of operation</h4>
			{#if areas === null}
				<p class="no-data">{NO_DATA}</p>
			{:else}
				{#if areas.national || areas.throughoutLondon || areas.boroughs.length}
					<ul class="chips" aria-label="Declared areas">
						{#if areas.national}<li class="tag accent">National</li>{/if}
						{#if areas.throughoutLondon}<li class="tag accent">Throughout London</li>{/if}
						{#each areas.boroughs as b (b.code)}
							<li class="tag">{b.name}</li>
						{/each}
					</ul>
				{/if}
				{#if cover}
					<p class="pp-count">
						Covers <strong>{cover.declared}</strong> of {cover.total} London boroughs
					</p>
				{/if}
				{#if areas.national}
					<p class="muted small">Declared as national. The map and table show London boroughs only.</p>
				{/if}

				<div class="pp-actions">
					<button
						type="button"
						class="secondary"
						aria-pressed={showOnMap}
						disabled={!areasLayer}
						onclick={() => (showOnMap = !showOnMap)}>Show areas on map</button
					>
					<button
						type="button"
						class="secondary"
						aria-expanded={showTable}
						aria-controls="{uid}-areas-table"
						onclick={() => (showTable = !showTable)}>Show areas as a table</button
					>
				</div>
				{#if showOnMap && !place.enabled}
					<p class="muted small" role="status">The areas appear on the map when Place is turned on.</p>
				{/if}

				<div class="pp-table" id="{uid}-areas-table" hidden={!showTable}>
					<table>
						<caption>Declared areas of operation by London borough</caption>
						<thead>
							<tr>
								<th scope="col">Borough</th>
								<th scope="col">Code</th>
								<th scope="col">Declared</th>
							</tr>
						</thead>
						<tbody>
							{#each rows as row (row.code)}
								<tr class:declared={row.declared}>
									<th scope="row">{row.name}</th>
									<td>{row.code}</td>
									<td>{row.declared ? 'Yes' : 'No'}</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
			{/if}
			<ProvenanceNote
				provenance={boundary ? [profile.areas.provenance, boundary.provenance] : profile.areas.provenance}
			/>
		</section>

		<section class="pp-block" aria-labelledby="{uid}-services">
			<h4 id="{uid}-services">Services</h4>
			{#if profile.services.value === null}
				<p class="no-data">{NO_DATA}</p>
			{:else if profile.services.value.length === 0}
				<p class="muted">No services listed for this charity.</p>
			{:else}
				<ul class="services">
					{#each profile.services.value as s (s.id)}
						{@const schedule = summariseSchedule(s.schedule)}
						<li class="service">
							<p class="svc-name">{s.name}</p>
							{#if s.description}<p class="muted small">{s.description}</p>{/if}
							<dl>
								<dt>Where</dt>
								<dd>
									{#if !s.location}
										<span class="no-data">{NO_DATA}</span>
									{:else if s.location.kind === 'service_location'}
										<span class="tag accent">Service location</span>
										{s.location.name}{#if s.location.address}, {s.location.address}{/if}{#if s.location.postcode}, {s.location.postcode}{/if}
									{:else}
										<span class="tag warn">{REGISTERED_ADDRESS_LABEL}</span>
										{#if s.location.address}{s.location.address}{/if}{#if s.location.postcode}{s.location.address ? ', ' : ''}{s.location.postcode}{/if}
									{/if}
								</dd>
								<dt>When</dt>
								<dd class:no-data={schedule === NO_DATA}>{schedule}</dd>
								<dt>Source</dt>
								<dd>{s.source}</dd>
							</dl>
						</li>
					{/each}
				</ul>
			{/if}
			<ProvenanceNote provenance={profile.services.provenance} />
		</section>
	{/if}
</div>

<style>
	.place-profile {
		display: grid;
		gap: 0.9rem;
	}

	.pp-lede {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem 0.75rem;
	}

	.pp-lede p {
		margin: 0;
	}

	.pp-block {
		display: grid;
		gap: 0.5rem;
		padding-top: 0.75rem;
		border-top: 1px solid var(--line);
	}

	h4 {
		margin: 0;
		font-size: 0.7rem;
		font-weight: 700;
		letter-spacing: 0.04em;
		text-transform: uppercase;
		color: var(--mute);
	}

	p {
		margin: 0;
	}

	.small {
		font-size: 0.8rem;
	}

	.no-data {
		color: var(--mute);
		font-style: italic;
	}

	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: 0.35rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.pp-count {
		font-size: 0.875rem;
		color: var(--ink-soft);
	}

	.pp-actions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
	}

	.pp-actions button {
		font-size: 0.8rem;
		padding: 0.4rem 0.7rem;
	}

	.pp-actions button[aria-pressed='true'],
	.pp-actions button[aria-expanded='true'] {
		background: var(--accent-soft);
		border-color: #99f6e4;
		color: var(--accent-ink);
	}

	.pp-table {
		max-height: 18rem;
		overflow: auto;
		border: 1px solid var(--line);
		border-radius: var(--radius);
		background: var(--surface-strong);
	}

	.pp-table[hidden] {
		display: none;
	}

	table {
		width: 100%;
		border-collapse: collapse;
		font-size: 0.8rem;
	}

	caption {
		text-align: left;
		padding: 0.5rem 0.65rem;
		font-weight: 600;
		color: var(--ink-soft);
	}

	th,
	td {
		text-align: left;
		padding: 0.3rem 0.65rem;
		border-top: 1px solid var(--line);
	}

	thead th {
		position: sticky;
		top: 0;
		background: var(--panel);
		font-size: 0.7rem;
		letter-spacing: 0.04em;
		text-transform: uppercase;
		color: var(--mute);
	}

	tbody th {
		font-weight: 500;
	}

	tr.declared td:last-child {
		font-weight: 600;
		color: var(--accent-ink);
	}

	.services {
		display: grid;
		gap: 0.6rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.service {
		display: grid;
		gap: 0.3rem;
		padding: 0.65rem 0.75rem;
		border: 1px solid var(--line);
		border-radius: var(--radius);
		background: var(--surface-strong);
	}

	.svc-name {
		font-weight: 600;
		color: var(--ink);
	}

	dl {
		display: grid;
		grid-template-columns: max-content 1fr;
		gap: 0.2rem 0.75rem;
		margin: 0;
		font-size: 0.82rem;
	}

	dt {
		color: var(--mute);
		font-weight: 600;
	}

	dd {
		margin: 0;
		color: var(--ink-soft);
	}

	dd .tag {
		margin-right: 0.25rem;
	}
</style>
