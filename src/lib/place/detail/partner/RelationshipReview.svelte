<script lang="ts">
	/** (e) Review inferred relationships: confirm, reject or not sure. Counts only, no trustee names. */
	import IllustrativeBadge from '#lib/place/ui/IllustrativeBadge.svelte';
	import {
		RELATIONSHIP_TYPE_LABEL,
		type InferredRelationship,
		type RelationshipVerdict
	} from './data.js';
	import { relationshipCountText, reviewCounts, setVerdict } from './logic.js';

	let {
		edges,
		value = $bindable()
	}: { edges: InferredRelationship[]; value: Record<string, RelationshipVerdict> } = $props();

	const uid = $props.id();
	const counts = $derived(reviewCounts(edges, value));
	const choices: { verdict: RelationshipVerdict; label: string }[] = [
		{ verdict: 'confirmed', label: 'Confirm' },
		{ verdict: 'rejected', label: 'Reject' },
		{ verdict: 'not_sure', label: 'Not sure' }
	];
	const statusText = { calculated: 'Calculated', inferred: 'Inferred' };
</script>

<div class="review">
	<p class="hint">
		The tool links charities using public data. Tell us whether each link describes a real
		relationship. A link does not imply trust, endorsement, acquaintance or access to funding.
		Shared trustees are shown as counts only, never names.
	</p>
	<p class="key">
		<span class="key-item">
			<span class="status calculated">Calculated</span> counted from register or grant data
		</span>
		<span class="key-item">
			<span class="status inferred">Inferred</span> a pattern in public data, not a documented link
		</span>
	</p>

	{#if edges.length === 0}
		<p class="muted">No relationships to review for this charity.</p>
	{:else}
		<p class="summary" aria-live="polite">
			{counts.confirmed} confirmed · {counts.rejected} rejected · {counts.not_sure} not sure · {counts.unreviewed}
			of
			{edges.length} not reviewed yet
		</p>
		<ul class="edges">
			{#each edges as edge, i (edge.id)}
				{@const verdict = value[edge.id] ?? null}
				<li>
					<fieldset class="edge" class:answered={verdict !== null} aria-describedby="{uid}-ev-{i}">
						<legend>
							{edge.target.name}
							{#if edge.target.borough}<span class="muted">· {edge.target.borough}</span>{/if}
						</legend>
						<p class="facts">
							<span class="status {edge.status}">{statusText[edge.status]}</span>
							{#if edge.count === null}
								<span>{RELATIONSHIP_TYPE_LABEL[edge.type]}:</span>
								<span class="tag nodata">No data</span>
							{:else}
								<strong>{relationshipCountText(edge)}</strong>
							{/if}
							{#if edge.illustrative}<IllustrativeBadge compact />{/if}
						</p>
						<p class="evidence" id="{uid}-ev-{i}">{edge.evidence}</p>
						<div class="choices">
							{#each choices as choice (choice.verdict)}
								<label class="choice {choice.verdict}" class:on={verdict === choice.verdict}>
									<input
										type="radio"
										name="{uid}-edge-{i}"
										value={choice.verdict}
										checked={verdict === choice.verdict}
										onchange={() => (value = setVerdict(value, edge.id, choice.verdict))}
									/>
									{choice.label}
								</label>
							{/each}
							{#if verdict !== null}
								<button
									type="button"
									class="ghost clear"
									onclick={() => (value = setVerdict(value, edge.id, null))}
								>
									Clear answer<span class="visually-hidden"> for {edge.target.name}</span>
								</button>
							{/if}
						</div>
					</fieldset>
				</li>
			{/each}
		</ul>
	{/if}
</div>

<style>
	.review {
		display: grid;
		gap: 0.6rem;
	}
	.hint,
	.key,
	.summary,
	.facts,
	.evidence {
		margin: 0;
	}
	.hint,
	.evidence {
		color: var(--mute);
		font-size: 0.82rem;
	}
	.key {
		display: flex;
		flex-wrap: wrap;
		gap: 0.35rem 0.5rem;
		align-items: center;
		font-size: 0.78rem;
		color: var(--ink-soft);
	}
	.key-item {
		display: inline-flex;
		gap: 0.35rem;
		align-items: center;
	}
	.summary {
		font-size: 0.88rem;
		font-weight: 600;
	}
	.edges {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: 0.5rem;
	}
	.edge {
		margin: 0;
		padding: 0.55rem 0.75rem 0.7rem;
		border: 1px solid var(--line);
		border-radius: var(--radius);
		background: var(--surface-strong);
		display: grid;
		gap: 0.4rem;
		min-width: 0;
	}
	.edge.answered {
		background: var(--surface);
	}
	legend {
		padding: 0 0.25rem;
		font-size: 0.9rem;
		font-weight: 600;
	}
	.facts {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
		align-items: center;
		font-size: 0.86rem;
	}
	/* Calculated and inferred links must look different: solid vs dashed outline. */
	.status {
		display: inline-flex;
		padding: 0.05rem 0.45rem;
		border-radius: 0.3rem;
		font-size: 0.7rem;
		font-weight: 700;
		letter-spacing: 0.02em;
	}
	.status.calculated {
		border: 1px solid #93c5fd;
		background: var(--sky-soft);
		color: #1e3a8a;
	}
	.status.inferred {
		border: 1px dashed #a8a29e;
		background: #fafaf9;
		color: #44403c;
	}
	.tag.nodata {
		background: repeating-linear-gradient(135deg, #f1f5f9 0 4px, #e2e8f0 4px 8px);
		border-color: #cbd5e1;
		color: #334155;
	}
	.choices {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
		align-items: center;
	}
	.choice {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		padding: 0.3rem 0.65rem 0.3rem 0.5rem;
		border: 1px solid var(--line-strong);
		border-radius: var(--radius);
		background: var(--surface-strong);
		font-size: 0.84rem;
		font-weight: 600;
		cursor: pointer;
	}
	.choice:has(input:focus-visible) {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}
	.choice input:focus-visible {
		outline: none;
	}
	.choice.on.confirmed {
		background: var(--accent-soft);
		border-color: #5eead4;
		color: var(--accent-ink);
	}
	.choice.on.rejected {
		background: #fef2f2;
		border-color: #fca5a5;
		color: #991b1b;
	}
	.choice.on.not_sure {
		background: var(--focus-soft);
		border-color: #fed7aa;
		color: #9a3412;
	}
	.clear {
		font-size: 0.8rem;
		padding: 0.3rem 0.5rem;
	}
	.visually-hidden {
		position: absolute;
		width: 1px;
		height: 1px;
		margin: -1px;
		overflow: hidden;
		clip: rect(0 0 0 0);
		white-space: nowrap;
	}
</style>
