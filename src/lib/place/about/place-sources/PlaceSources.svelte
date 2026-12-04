<script lang="ts">
	/** About section: every source behind Place, its licence and status, and how to read Place. */
	import SourcesTable from './SourcesTable.svelte';
	import {
		STATUS_LABELS,
		STATUS_ORDER,
		countByStatus,
		getPlaceSources,
		type PlaceSource,
		type SourceStatus
	} from './data.js';

	let sources = $state<PlaceSource[] | null>(null);
	let failed = $state(false);
	let filter = $state<SourceStatus | 'all'>('all');

	getPlaceSources()
		.then((list) => (sources = list))
		.catch(() => (failed = true));

	const counts = $derived(countByStatus(sources ?? []));
	const shown = $derived(
		(sources ?? []).filter((s) => filter === 'all' || s.status === filter)
	);
	const caption = $derived(
		filter === 'all'
			? 'Place data sources and licences'
			: `Place data sources and licences: ${STATUS_LABELS[filter]}`
	);
</script>

<section class="place-sources" aria-labelledby="place-sources-title">
	<header class="head">
		<p class="kicker">Place</p>
		<h2 id="place-sources-title">Place data sources and licences</h2>
		<p class="lede">
			Every source the Place map and panels draw on, who publishes it, what Place uses it for, the
			geography it comes at and the licence and attribution it carries. Details for live sources come
			from the provenance shipped with each data export.
		</p>
		<ul class="status-key" aria-label="What each status means">
			<li><strong>Live</strong>: real data is exported for Place and shown today.</li>
			<li>
				<strong>Internal only</strong>: the licence does not allow republishing, so the data is used for
				internal analysis and never shown as a layer.
			</li>
			<li><strong>Planned</strong>: in the Place plan, with no data exported yet.</li>
		</ul>
	</header>

	<aside class="how-to-read" aria-labelledby="place-how-to-read">
		<h3 id="place-how-to-read">How to read Place</h3>
		<dl>
			<div>
				<dt>Registered address is not a service location</dt>
				<dd>
					A charity's point on the map is where it is registered, which is often a head office. These
					points are labelled "Registered address, not a service location" and are never used to work
					out rates or gaps. Where services are actually delivered comes from service directories, shown
					as a separate layer.
				</dd>
			</div>
			<div>
				<dt>Missing is not zero</dt>
				<dd>
					"No data" means the source has no value for that area: suppressed, not published or not yet
					loaded. It has its own legend swatch and is never drawn or counted as zero.
				</dd>
			</div>
			<div>
				<dt>Native resolution</dt>
				<dd>
					Each indicator is shown only at the geography it is published for (LSOA, ward, MSOA or
					borough). Borough figures are either the publisher's own or recomputed from numerators and
					denominators, never averaged from rates, and every rate shows both.
				</dd>
			</div>
			<div>
				<dt>No scores or rankings</dt>
				<dd>
					Place does not combine indicators into a score or rank areas or charities. IMD 2025 is a
					published composite index and is labelled as one. Areas that stand out are described as worth
					investigating further, with their raw values and sources.
				</dd>
			</div>
		</dl>
	</aside>

	{#if failed}
		<p class="state error" role="alert">The source list could not be loaded. Reload the page to try again.</p>
	{:else if !sources}
		<p class="state" aria-live="polite">Loading sources…</p>
	{:else}
		<div class="filters" role="group" aria-label="Show sources by status">
			<button type="button" aria-pressed={filter === 'all'} onclick={() => (filter = 'all')}>
				All <span class="count">{sources.length}</span>
			</button>
			{#each STATUS_ORDER as status (status)}
				<button
					type="button"
					aria-pressed={filter === status}
					disabled={counts[status] === 0}
					onclick={() => (filter = status)}
				>
					{STATUS_LABELS[status]} <span class="count">{counts[status]}</span>
				</button>
			{/each}
		</div>

		<SourcesTable sources={shown} {caption} />

		<p class="foot">
			Licences for live sources are as recorded in each export's provenance; open a source's details to
			see every record behind it. Licences for planned sources are as recorded in the Place plan,
			checked on 4 December 2026, and are checked again before any data is published. Data whose
			licence does not allow republishing is used for internal analysis only and is not shown as a
			layer.
		</p>
	{/if}
</section>

<style>
	.place-sources {
		display: grid;
		gap: 1rem;
		padding: 1rem 1.1rem;
		border: 1px solid var(--line, #d5e5e1);
		border-radius: var(--radius-lg, 0.75rem);
		background: linear-gradient(180deg, #ffffff 0%, #f3faf7 100%);
		min-width: 0;
	}

	.head {
		display: grid;
		gap: 0.35rem;
	}

	.kicker {
		margin: 0;
		font-size: 0.68rem;
		font-weight: 700;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--accent-ink, #115e59);
	}

	h2 {
		font-size: 1.3rem;
	}

	.lede {
		margin: 0;
		color: var(--ink-soft, #2f4f4a);
		max-width: 46rem;
		font-size: 0.95rem;
	}

	.status-key {
		margin: 0.25rem 0 0;
		padding-left: 1.1rem;
		display: grid;
		gap: 0.15rem;
		font-size: 0.84rem;
		color: var(--ink-soft, #2f4f4a);
		max-width: 52rem;
	}

	.how-to-read {
		padding: 0.85rem 0.95rem;
		border: 1px solid var(--line, #d5e5e1);
		border-radius: var(--radius, 0.5rem);
		background: var(--sky-soft, #e8f4fc);
	}

	h3 {
		font-size: 1.02rem;
		margin-bottom: 0.5rem;
	}

	dl {
		margin: 0;
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 0.65rem 1.1rem;
	}

	dt {
		font-weight: 700;
		font-size: 0.86rem;
		color: var(--ink, #0f2f2c);
	}

	dd {
		margin: 0.15rem 0 0;
		font-size: 0.84rem;
		color: var(--ink-soft, #2f4f4a);
	}

	.filters {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
	}

	.filters button {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		padding: 0.35rem 0.7rem;
		font-size: 0.8rem;
		font-weight: 600;
		background: var(--surface-strong, #fff);
		color: var(--ink-soft, #2f4f4a);
		border: 1px solid var(--line-strong, #b8d0ca);
		border-radius: 999px;
	}

	.filters button:hover:not(:disabled):not([aria-pressed='true']) {
		background: var(--accent-soft, #ccfbf1);
		border-color: #99f6e4;
		color: var(--accent-ink, #115e59);
	}

	.filters button[aria-pressed='true'] {
		background: var(--ink, #0f2f2c);
		border-color: var(--ink, #0f2f2c);
		color: #fff;
	}

	.filters button:disabled {
		cursor: default;
	}

	.count {
		font-variant-numeric: tabular-nums;
		font-weight: 700;
		opacity: 0.75;
	}

	.state {
		margin: 0;
		color: var(--mute, #5b736e);
		font-size: 0.875rem;
	}

	.state.error {
		color: var(--danger, #b91c1c);
		font-weight: 600;
	}

	.foot {
		margin: 0;
		color: var(--mute, #5b736e);
		font-size: 0.78rem;
		max-width: 60rem;
	}

	@media (max-width: 720px) {
		.place-sources {
			padding: 0.85rem 0.8rem;
		}

		dl {
			grid-template-columns: minmax(0, 1fr);
		}
	}
</style>
