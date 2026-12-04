<script lang="ts">
	/**
	 * "Where they work": UK-CAT activity tags, declared areas of operation (with a map layer and a
	 * table alternative), the registered address borough and Open Sessions services matched to the
	 * charity (inferred). Real data from data.ts.
	 */
	import { untrack } from 'svelte';
	import { place } from '#lib/place/state.svelte.js';
	import { publishedLayers } from '#lib/place/registry.js';
	import type { CharityRef, Provenance } from '#lib/place/types.js';
	import ProvenanceNote from '#lib/place/ui/ProvenanceNote.svelte';
	import { getPlaceProfile } from './data.js';
	import {
		BASIS_LABEL,
		BOROUGH_BOUNDARY_ID,
		INFERRED_LABEL,
		NO_DATA,
		OWNER,
		REGISTERED_ADDRESS_LABEL,
		areaRows,
		buildAreasLayer,
		confidenceLabel,
		coverage,
		matchKey,
		matchMethodLabel,
		scheduleText,
		type PlaceProfile
	} from './profile.js';

	let { charity }: { charity: CharityRef } = $props();

	const uid = $props.id();
	const boundary = publishedLayers.find((e) => e.id === BOROUGH_BOUNDARY_ID);
	/** Sessions shown per organisation before "Show all". */
	const SERVICES_SHOWN = 5;

	let profile = $state<PlaceProfile | null>(null);
	let failed = $state(false);
	let showOnMap = $state(false);
	let showTable = $state(false);
	let expanded = $state<Record<string, boolean>>({});

	$effect(() => {
		const current = charity;
		let cancelled = false;
		profile = null;
		failed = false;
		expanded = {};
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

	const flat = (p: Provenance | Provenance[]) => (Array.isArray(p) ? p : [p]);

	const areas = $derived(profile?.areas.value ?? null);
	const registered = $derived(profile?.registered.value ?? null);
	const rows = $derived(areas ? areaRows(areas) : []);
	const cover = $derived(areas ? coverage(areas) : null);
	const areasProvenance = $derived(
		profile ? [...flat(profile.areas.provenance), ...flat(profile.registered.provenance)] : []
	);
	const areasLayer = $derived(
		profile && areas && boundary
			? buildAreasLayer(areas, boundary, {
					provenance: flat(profile.areas.provenance),
					title: `Declared areas of operation: ${charity.name}`
				})
			: null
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
	<p class="muted">
		What {charity.name} does, where it says it works and services that may be run by it.
	</p>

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
				<p class="muted">No UK-CAT activity tags matched this charity.</p>
			{:else}
				<ul class="groups" aria-label="Activity tags (UK-CAT)">
					{#each profile.tags.value as g (g.code)}
						<li>
							<span class="tag accent">{g.label}</span>
							{#each g.tags as tag (tag.code)}
								<span class="tag">{tag.label}</span>
							{/each}
						</li>
					{/each}
				</ul>
				<p class="muted small">
					Tags are modelled by UK-CAT from the charity's name and activities, not chosen by the
					charity.
				</p>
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
				{:else}
					<p class="muted">No London borough declared.</p>
				{/if}
				{#if cover}
					<p class="pp-count">
						Covers <strong>{cover.declared}</strong> of {cover.total} London boroughs{#if cover.named && cover.named < cover.declared}
							({cover.named} named){/if}
					</p>
				{/if}
				{#if areas.national}
					<p class="muted small">
						Declared as national (throughout England and Wales). The map and table show London
						boroughs only.
					</p>
				{/if}

				<div class="pp-actions">
					<button
						type="button"
						class="secondary"
						aria-pressed={showOnMap}
						disabled={!areasLayer}
						onclick={() => (showOnMap = !showOnMap)}
					>
						Show areas on map
					</button>
					<button
						type="button"
						class="secondary"
						aria-expanded={showTable}
						aria-controls="{uid}-areas-table"
						onclick={() => (showTable = !showTable)}
					>
						Show areas as a table
					</button>
				</div>
				{#if showOnMap && !place.enabled}
					<p class="muted small" role="status">
						The areas appear on the map when Place is turned on.
					</p>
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
									<td>{row.basis ? BASIS_LABEL[row.basis] : 'No'}</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
			{/if}
			<p class="small registered">
				<span class="tag warn">{REGISTERED_ADDRESS_LABEL}</span>
				{#if registered?.borough}
					Registered in {registered.borough.name}
				{:else}
					Borough: <span class="no-data">{NO_DATA}</span>
				{/if}
			</p>
			<p class="muted small">
				Self-declared on the charity register; not checked against activity.
			</p>
			<ProvenanceNote
				provenance={boundary ? [...areasProvenance, boundary.provenance] : areasProvenance}
			/>
		</section>

		<section class="pp-block" aria-labelledby="{uid}-services">
			<h4 id="{uid}-services">Services</h4>
			<p class="muted small">
				<span class="tag warn">{INFERRED_LABEL}</span>
				Open Sessions listings from organisations whose website or name matches this charity. Not confirmed
				by the charity: worth investigating further. Open Sessions lists physical activity sessions only,
				so no match does not mean no services.
			</p>
			{#if profile.services.value === null}
				<p class="no-data">{NO_DATA}</p>
			{:else if profile.services.value.length === 0}
				<p class="muted">No matching Open Sessions listings.</p>
			{:else}
				<ul class="matches">
					{#each profile.services.value as m (matchKey(m))}
						{@const key = matchKey(m)}
						{@const shown = expanded[key] ? m.services : m.services.slice(0, SERVICES_SHOWN)}
						<li class="match">
							<p class="org">
								{m.organisationName ?? m.organisationWebsite ?? 'Organisation name not published'}
							</p>
							<p class="muted small">
								Matched by {matchMethodLabel(m.method)} · {confidenceLabel(m.confidence)} confidence ({m.confidence.toFixed(
									2
								)}) · {m.services.length}
								{m.services.length === 1 ? 'session' : 'sessions'}
							</p>
							<ul class="services">
								{#each shown as s (s.id)}
									{@const schedule = scheduleText(s.schedule)}
									<li class="service">
										<p class="svc-name" class:no-data={!s.name}>{s.name ?? NO_DATA}</p>
										<dl>
											<dt>Where</dt>
											<dd>
												<span class="tag accent">Session venue</span>
												{#if s.venue.borough}{s.venue.borough.name}{:else}<span class="no-data">
														{NO_DATA}
													</span>{/if}
											</dd>
											<dt>When</dt>
											<dd class:no-data={schedule === NO_DATA}>{schedule}</dd>
											<dt>Source</dt>
											<dd>
												{#if s.url}<a href={s.url} rel="noopener noreferrer" target="_blank">
														{s.source}
													</a>{:else}{s.source}{/if}
											</dd>
										</dl>
									</li>
								{/each}
							</ul>
							{#if m.services.length > SERVICES_SHOWN}
								<button
									type="button"
									class="secondary more"
									aria-expanded={!!expanded[key]}
									onclick={() => (expanded = { ...expanded, [key]: !expanded[key] })}
								>
									{expanded[key] ? 'Show fewer' : `Show all ${m.services.length} sessions`}
								</button>
							{/if}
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

	.groups {
		display: grid;
		gap: 0.35rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.groups li {
		display: flex;
		flex-wrap: wrap;
		gap: 0.35rem;
	}

	.pp-count {
		font-size: 0.875rem;
		color: var(--ink-soft);
	}

	.registered {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.35rem;
		color: var(--ink-soft);
	}

	.pp-actions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
	}

	.pp-actions button,
	.more {
		font-size: 0.8rem;
		padding: 0.4rem 0.7rem;
	}

	.more {
		justify-self: start;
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

	.matches,
	.services {
		display: grid;
		gap: 0.6rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.match {
		display: grid;
		gap: 0.4rem;
	}

	.org {
		font-weight: 600;
		color: var(--ink);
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
