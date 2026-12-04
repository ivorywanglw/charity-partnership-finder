<script lang="ts">
	import { page } from '$app/state';
	import type { Snippet } from 'svelte';
	let { children, backHref = '/' }: { children: Snippet; backHref?: string } = $props();
</script>

<div class="funding-shell">
	<header class="funding-top">
		<a class="wordmark" href={backHref}>Charity Peer Finder</a>
		<nav aria-label="Workspace navigation">
			<a href={backHref}>Workspace</a>
			<a href="/funders" aria-current={page.url.pathname === '/funders' ? 'page' : undefined}>
				Funders
			</a>
			<a
				href="/grants?tab=awards"
				aria-current={page.url.pathname === '/grants' ? 'page' : undefined}
			>
				Grant history
			</a>
		</nav>
		<a class="settings-link" href="/settings">Settings</a>
	</header>
	<main>{@render children()}</main>
	<footer>
		Public grant records and programme sources · <a
			href="https://github.com/poteris-hackday-projects/hd1-charity-toolkit"
		>
			Project source
		</a>
	</footer>
</div>

<style>
	.funding-shell {
		width: min(1480px, calc(100% - 1.5rem));
		margin: 0 auto;
		padding: 0.85rem 0 1.25rem;
	}
	.funding-top {
		position: sticky;
		top: 0.35rem;
		z-index: 20;
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 0.75rem 1.25rem;
		padding: 0.85rem 1rem;
		background: linear-gradient(135deg, #f7fcfa, #eaf7f2 55%, #f3faf7);
		border: 1px solid var(--line);
		border-radius: var(--radius-lg);
		box-shadow: var(--shadow);
	}
	.wordmark {
		font-size: 1.35rem;
		text-decoration: none;
		margin-right: auto;
	}
	nav {
		display: flex;
		flex-wrap: wrap;
		gap: 0.15rem;
		padding: 0.15rem;
		border: 1px solid var(--line);
		background: rgba(15, 118, 110, 0.08);
		border-radius: var(--radius);
	}
	nav a,
	.settings-link {
		padding: 0.5rem 0.85rem;
		font-size: 0.875rem;
		font-weight: 500;
		text-decoration: none;
		border: 1px solid transparent;
		border-radius: var(--radius);
		color: var(--ink-soft);
	}
	nav a:hover,
	.settings-link:hover {
		background: var(--accent-soft);
	}
	nav a[aria-current='page'] {
		background: var(--surface-strong);
		color: var(--accent-ink);
		border-color: #99f6e4;
	}
	main {
		padding: 1.25rem 1rem;
	}
	footer {
		padding: 0.75rem 1rem;
		font-size: 0.78rem;
		color: var(--mute);
	}
	@media (max-width: 600px) {
		main {
			padding: 0.75rem 0;
		}
		.funding-top {
			position: static;
			gap: 0.5rem;
		}
		nav {
			order: 3;
			width: 100%;
		}
		nav a {
			flex: 1;
			text-align: center;
			padding: 0.5rem;
			font-size: 0.8rem;
		}
	}
</style>
