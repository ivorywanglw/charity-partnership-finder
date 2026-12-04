<script lang="ts">
	type Child = {
		id: string;
		title: string;
		subtitle: string;
		badges?: { label: string; kind?: 'chair' | 'shared' | 'default' }[];
		href?: string;
	};

	type Props = {
		rootTitle: string;
		rootSubtitle: string;
		rootKind: 'person' | 'org';
		rootBadges?: { label: string; kind?: 'chair' | 'shared' | 'default' }[];
		children: Child[];
		onSelectChild?: (id: string) => void;
		activeChildId?: string | null;
	};

	let {
		rootTitle,
		rootSubtitle,
		rootKind,
		rootBadges = [],
		children,
		onSelectChild,
		activeChildId = null
	}: Props = $props();
</script>

<div class="chart" class:person={rootKind === 'person'} class:org={rootKind === 'org'}>
	<div class="chart-root">
		<div class="node root-node" class:person={rootKind === 'person'} class:org={rootKind === 'org'}>
			<span class="node-kind">{rootKind === 'person' ? 'Trustee' : 'Charity'}</span>
			<strong class="node-title">{rootTitle}</strong>
			<span class="node-sub">{rootSubtitle}</span>
			{#if rootBadges.length}
				<div class="node-badges">
					{#each rootBadges as badge}
						<span class="badge" class:chair={badge.kind === 'chair'} class:shared={badge.kind === 'shared'}
							>{badge.label}</span
						>
					{/each}
				</div>
			{/if}
		</div>
	</div>

	{#if children.length}
		<div class="chart-spine" aria-hidden="true"></div>
		{#if children.length > 1}
			<div class="chart-rail" aria-hidden="true"></div>
		{/if}
		<ul class="chart-children" style="--n: {children.length}">
			{#each children as child}
				<li>
					<div class="child-stem" aria-hidden="true"></div>
					<button
						type="button"
						class="node child-node"
						class:on={activeChildId === child.id}
						onclick={() => onSelectChild?.(child.id)}
					>
						<strong class="node-title">{child.title}</strong>
						<span class="node-sub">{child.subtitle}</span>
						{#if child.badges?.length}
							<div class="node-badges">
								{#each child.badges as badge}
									<span
										class="badge"
										class:chair={badge.kind === 'chair'}
										class:shared={badge.kind === 'shared'}>{badge.label}</span
									>
								{/each}
							</div>
						{/if}
					</button>
					{#if child.href}
						<a class="node-link" href={child.href} target="_blank" rel="noreferrer">Profile</a>
					{/if}
				</li>
			{/each}
		</ul>
	{:else}
		<p class="chart-empty muted">No linked organisations in this search set.</p>
	{/if}
</div>

<style>
	.chart {
		--line: #b8d0ca;
		--ink: #0f2f2c;
		--mute: #5b736e;
		--accent: #0f766e;
		--surface: #ffffff;
		padding: 0.35rem 0.15rem 0.5rem;
		overflow-x: auto;
	}

	.chart-root {
		display: flex;
		justify-content: center;
	}

	.node {
		display: grid;
		gap: 0.2rem;
		min-width: 11rem;
		max-width: 16rem;
		padding: 0.7rem 0.85rem;
		border: 1px solid var(--line);
		border-radius: 0.65rem;
		background: var(--surface);
		text-align: left;
		box-shadow: 0 6px 18px rgba(15, 118, 110, 0.08);
	}

	.root-node {
		min-width: min(18rem, 100%);
		max-width: 22rem;
		border-width: 2px;
	}

	.root-node.person {
		border-color: #fdba74;
		background: linear-gradient(165deg, #fffaf3 0%, #ffffff 70%);
	}

	.root-node.org {
		border-color: #5eead4;
		background: linear-gradient(165deg, #f0fdfa 0%, #ffffff 70%);
	}

	.node-kind {
		font-size: 0.65rem;
		font-weight: 700;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--accent);
	}

	.node-title {
		font-family: 'Newsreader', Georgia, serif;
		font-size: 1rem;
		font-weight: 600;
		color: var(--ink);
		line-height: 1.25;
	}

	.node-sub {
		font-size: 0.78rem;
		color: var(--mute);
		line-height: 1.35;
	}

	.node-badges {
		display: flex;
		flex-wrap: wrap;
		gap: 0.25rem;
		margin-top: 0.25rem;
	}

	.badge {
		display: inline-flex;
		padding: 0.08rem 0.4rem;
		border-radius: 999px;
		font-size: 0.66rem;
		font-weight: 700;
		background: #ccfbf1;
		color: #115e59;
	}

	.badge.chair {
		background: #ffedd5;
		color: #9a3412;
	}

	.badge.shared {
		background: #fef3c7;
		color: #92400e;
	}

	.chart-spine {
		width: 2px;
		height: 1.1rem;
		margin: 0 auto;
		background: linear-gradient(180deg, #99f6e4, #b8d0ca);
		border-radius: 999px;
	}

	.chart-rail {
		height: 2px;
		margin: 0 auto;
		width: min(100%, calc(var(--n, 2) * 12rem));
		max-width: calc(100% - 2rem);
		background: #b8d0ca;
		border-radius: 999px;
	}

	.chart-children {
		list-style: none;
		margin: 0;
		padding: 0 0.25rem;
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		gap: 0.75rem 1rem;
	}

	.chart-children > li {
		display: grid;
		justify-items: center;
		gap: 0.35rem;
		flex: 0 1 13rem;
	}

	.child-stem {
		width: 2px;
		height: 0.85rem;
		background: #b8d0ca;
		border-radius: 999px;
	}

	.child-node {
		width: 100%;
		cursor: pointer;
		font: inherit;
		color: var(--ink);
		background: #ffffff;
		border: 1px solid var(--line);
		transition:
			border-color 140ms ease,
			background 140ms ease,
			color 140ms ease,
			transform 140ms ease,
			box-shadow 140ms ease;
	}

	/* Override global dark button:hover — keep soft teal highlight */
	.child-node:hover,
	.child-node:hover:not(:disabled),
	.child-node.on {
		background: #f0fdfa;
		border-color: #5eead4;
		color: var(--ink);
		transform: translateY(-1px);
		box-shadow: 0 8px 18px rgba(15, 118, 110, 0.1);
	}

	.child-node.on {
		background: #ecfdf5;
		border-color: #2dd4bf;
	}

	.child-node:hover .node-title,
	.child-node.on .node-title {
		color: #0f2f2c;
	}

	.child-node:hover .node-sub,
	.child-node.on .node-sub {
		color: #5b736e;
	}

	.node-link {
		font-size: 0.75rem;
		font-weight: 700;
		color: #115e59;
	}

	.chart-empty {
		text-align: center;
		margin: 1rem 0 0;
	}

	.muted {
		color: var(--mute);
	}

	@media (max-width: 720px) {
		.chart-rail {
			display: none;
		}

		.chart-children {
			flex-direction: column;
			align-items: center;
		}

		.chart-children > li {
			flex: 0 1 auto;
			width: min(100%, 18rem);
		}
	}
</style>
