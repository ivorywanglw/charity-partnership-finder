<script lang="ts">
	/**
	 * Collaborate panel: for a focus charity, other London charities worth investigating further,
	 * grouped by reason, with evidence. No composite score and no ranking across groups.
	 * All data is illustrative for now (see data.ts).
	 */
	import { onDestroy, untrack } from 'svelte';
	import { place } from '#lib/place/state.svelte.js';
	import { LONDON_BOROUGHS } from '#lib/place/boroughs.js';
	import IllustrativeBadge from '#lib/place/ui/IllustrativeBadge.svelte';
	import ReasonGroupView from './ReasonGroup.svelte';
	import {
		DEFAULT_PERIOD_YEARS,
		PERIOD_OPTIONS,
		getCollaborationSuggestions,
		getComplementaryActivities,
		getFocusOperatingAreas
	} from './data.js';
	import { showOnMapLayers, type CollaborationResult, type ReasonKind, type Suggestion } from './logic.js';
	import { shortlist } from './shortlist.svelte.js';

	const OWNER = 'collaborate';
	const boroughs = [...LONDON_BOROUGHS].sort((a, b) => a.name.localeCompare(b.name));

	// Focus: the workspace focus charity, else one the user picks from the peers.
	let pickedId = $state('');
	const focus = $derived(
		place.context.focus ?? place.context.peers.find((p) => p.id === pickedId) ?? null
	);

	// Borough: the user's choice, else the focus charity's first declared operating borough,
	// else the selected area if it is a borough. Never derived from a registered address.
	let chosenBorough = $state<string | null>(null);
	let defaultBorough = $state('');
	const selectedBorough = $derived(place.selectedArea?.level === 'borough' ? place.selectedArea.code : '');
	$effect(() => {
		const id = focus?.id;
		const fallback = selectedBorough;
		if (!id) {
			defaultBorough = fallback;
			return;
		}
		let live = true;
		getFocusOperatingAreas(id).then((a) => {
			if (live) defaultBorough = a.boroughs[0]?.code ?? fallback;
		});
		return () => {
			live = false;
		};
	});
	const boroughCode = $derived(chosenBorough ?? defaultBorough);

	let periodYears = $state<number>(DEFAULT_PERIOD_YEARS);
	let includeNational = $state(false);

	let result = $state<CollaborationResult | null>(null);
	let loading = $state(false);
	let error = $state('');
	let mappedId = $state<string | null>(null);

	$effect(() => {
		const id = focus?.id;
		const query = { borough: boroughCode, periodYears, includeNational };
		untrack(() => {
			place.clearLayers(OWNER);
			mappedId = null;
		});
		if (!id || !query.borough) {
			result = null;
			return;
		}
		let live = true;
		loading = true;
		error = '';
		getCollaborationSuggestions(id, query)
			.then((r) => {
				if (live) result = r;
			})
			.catch((e: unknown) => {
				if (live) error = e instanceof Error ? e.message : 'Could not load suggestions.';
			})
			.finally(() => {
				if (live) loading = false;
			});
		return () => {
			live = false;
		};
	});

	onDestroy(() => place.clearLayers(OWNER));

	function showOnMap(s: Suggestion, kind: ReasonKind) {
		if (!result) return;
		place.setLayers(OWNER, showOnMapLayers(result.focusServiceLocation, s, kind));
		mappedId = `${kind}:${s.charity.id}`;
	}

	function clearMap() {
		place.clearLayers(OWNER);
		mappedId = null;
	}

	const boroughName = $derived(boroughs.find((b) => b.code === boroughCode)?.name ?? '');
	const purpose = $derived(place.context.purpose || focus?.purpose || '');
	const complementary = getComplementaryActivities();
</script>

<section class="collaborate" aria-labelledby="collaborate-title">
	<header class="intro">
		<h3 id="collaborate-title">Collaborate</h3>
		<IllustrativeBadge />
	</header>
	<p class="lede">
		Other London charities worth investigating further, grouped by why they could fit. Each reason
		shows its evidence and source. There is no combined score or ranking.
	</p>

	<div class="controls">
		<div class="field">
			<span class="label" id="collab-focus-label">Collaborate with</span>
			{#if place.context.focus}
				<strong>{place.context.focus.name}</strong>
			{:else if place.context.peers.length}
				<select
					aria-labelledby="collab-focus-label"
					bind:value={pickedId}
					onchange={() => (chosenBorough = null)}
				>
					<option value="">Choose a charity</option>
					{#each place.context.peers as p (p.id)}
						<option value={p.id}>{p.name}</option>
					{/each}
				</select>
			{:else}
				<span class="muted">No charity open</span>
			{/if}
		</div>

		<label class="field">
			<span class="label">Borough</span>
			<select value={boroughCode} onchange={(e) => (chosenBorough = e.currentTarget.value || null)}>
				{#if !boroughCode}<option value="">Choose a borough</option>{/if}
				{#each boroughs as b (b.code)}
					<option value={b.code}>{b.name}</option>
				{/each}
			</select>
		</label>

		<label class="field">
			<span class="label">Period</span>
			<select bind:value={periodYears}>
				{#each PERIOD_OPTIONS as y (y)}
					<option value={y}>Last {y} year{y === 1 ? '' : 's'}</option>
				{/each}
			</select>
		</label>

		<label class="toggle">
			<input type="checkbox" bind:checked={includeNational} />
			Include national charities
		</label>
	</div>

	{#if !focus}
		<p class="notice">
			{place.context.peers.length
				? 'Choose a charity above to see other charities worth investigating further.'
				: 'Open a charity in the workspace to see other charities worth investigating further.'}
		</p>
	{:else if !boroughCode}
		<p class="notice">Choose a borough to see suggestions.</p>
	{:else if error}
		<p class="notice error" role="alert">{error}</p>
	{:else if result}
		<div class="status-line" aria-live="polite">
			{#if loading}<span>Updating…</span>{/if}
			{#if result.hiddenNational > 0}
				<span>
					{result.hiddenNational} national
					{result.hiddenNational === 1 ? 'charity is' : 'charities are'} hidden. Switch on “Include national
					charities” to show them.
				</span>
			{/if}
			{#if mappedId}
				<button type="button" class="link" onclick={clearMap}>Clear map</button>
			{/if}
		</div>

		<div class="groups">
			{#each result.groups as group (group.kind)}
				<ReasonGroupView
					{group}
					{boroughName}
					focus={{ id: focus.id, name: focus.name }}
					{purpose}
					{mappedId}
					onShowOnMap={showOnMap}
				/>
			{/each}
		</div>
	{:else if loading}
		<p class="notice" aria-live="polite">Loading suggestions…</p>
	{/if}

	{#if shortlist.entries.length}
		<section class="shortlist" aria-label="Collaborate shortlist">
			<h4>Shortlist ({shortlist.entries.length})</h4>
			<ul>
				{#each shortlist.entries as e (e.id)}
					<li>
						{e.name}
						<span class="muted">{e.number}</span>
						{#if e.illustrative}<IllustrativeBadge compact />{/if}
						<button type="button" class="link" onclick={() => shortlist.remove(e.id)}>Remove</button>
					</li>
				{/each}
			</ul>
			<p class="muted small">Kept in this tab for now. It will join the Compare shortlist later.</p>
		</section>
	{/if}

	<details class="complementary" id="collaborate-complementary">
		<summary>Complementary activities table</summary>
		{#await complementary then rows}
			<table>
				<thead>
					<tr><th scope="col">Activity</th><th scope="col">Works with</th><th scope="col">Why</th><th scope="col">Owner</th></tr>
				</thead>
				<tbody>
					{#each rows as row (row.a + row.b)}
						<tr><td>{row.aLabel}</td><td>{row.bLabel}</td><td>{row.rationale}</td><td>{row.owner}</td></tr>
					{/each}
				</tbody>
			</table>
			<p class="muted small">Human-authored. Owner and review process to be confirmed.</p>
		{/await}
	</details>

	<p class="disclaimer" role="note">
		These are documented or calculated relationships. They do not imply trust, endorsement,
		acquaintance or access to funding.
	</p>
</section>

<style>
	.collaborate {
		display: grid;
		gap: 0.7rem;
		color: var(--ink, #0f2f2c);
	}
	.intro {
		display: flex;
		align-items: center;
		gap: 0.5rem;
	}
	h3 {
		margin: 0;
		font-size: 1.05rem;
	}
	.lede {
		margin: 0;
		font-size: 0.85rem;
		color: var(--ink-soft, #2f4f4a);
	}
	.controls {
		display: flex;
		flex-wrap: wrap;
		gap: 0.6rem 0.9rem;
		align-items: flex-end;
		padding: 0.6rem 0.7rem;
		border: 1px solid var(--line, #d5e5e1);
		border-radius: var(--radius-lg, 0.75rem);
		background: var(--surface-strong, #fff);
	}
	.field {
		display: grid;
		gap: 0.15rem;
		font-size: 0.85rem;
	}
	.label {
		font-size: 0.72rem;
		font-weight: 600;
		color: var(--mute, #5b736e);
		text-transform: uppercase;
		letter-spacing: 0.04em;
	}
	select {
		font: inherit;
		font-size: 0.85rem;
		padding: 0.2rem 0.35rem;
		border: 1px solid var(--line-strong, #b8d0ca);
		border-radius: var(--radius, 0.5rem);
		background: var(--surface, #f4fbf8);
		color: inherit;
	}
	.toggle {
		display: inline-flex;
		gap: 0.35rem;
		align-items: center;
		font-size: 0.85rem;
	}
	.notice {
		margin: 0;
		padding: 0.7rem;
		font-size: 0.85rem;
		border: 1px dashed var(--line-strong, #b8d0ca);
		border-radius: var(--radius, 0.5rem);
		color: var(--ink-soft, #2f4f4a);
	}
	.notice.error {
		color: var(--danger, #b91c1c);
	}
	.status-line {
		display: flex;
		flex-wrap: wrap;
		gap: 0.6rem;
		font-size: 0.8rem;
		color: var(--mute, #5b736e);
	}
	.status-line:empty {
		display: none;
	}
	.groups {
		display: grid;
		gap: 0.6rem;
	}
	.link {
		font: inherit;
		font-size: 0.78rem;
		background: none;
		border: none;
		padding: 0;
		color: var(--accent-ink, #115e59);
		text-decoration: underline;
		cursor: pointer;
	}
	.shortlist {
		padding: 0.6rem 0.7rem;
		border: 1px solid var(--line, #d5e5e1);
		border-radius: var(--radius-lg, 0.75rem);
		background: var(--surface-strong, #fff);
	}
	.shortlist h4 {
		margin: 0 0 0.3rem;
		font-size: 0.9rem;
	}
	.shortlist ul {
		margin: 0;
		padding-left: 1.1rem;
		font-size: 0.82rem;
	}
	.muted {
		color: var(--mute, #5b736e);
	}
	.small {
		font-size: 0.74rem;
		margin: 0.3rem 0 0;
	}
	.complementary {
		font-size: 0.8rem;
	}
	.complementary summary {
		cursor: pointer;
		color: var(--accent-ink, #115e59);
	}
	.complementary table {
		margin-top: 0.4rem;
		border-collapse: collapse;
		width: 100%;
		font-size: 0.76rem;
	}
	.complementary th,
	.complementary td {
		text-align: left;
		vertical-align: top;
		padding: 0.25rem 0.35rem;
		border-bottom: 1px solid var(--line, #d5e5e1);
	}
	.disclaimer {
		position: sticky;
		bottom: 0;
		margin: 0;
		padding: 0.55rem 0.7rem;
		font-size: 0.8rem;
		color: var(--ink-soft, #2f4f4a);
		background: var(--panel, #edf7f3);
		border: 1px solid var(--line, #d5e5e1);
		border-radius: var(--radius, 0.5rem);
	}
</style>
