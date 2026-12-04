<script lang="ts">
	import '../app.css';
	import { page } from '$app/state';

	let { children } = $props();

	const links = [
		{ href: '/', label: 'Home' },
		{ href: '/peers', label: 'Peers' },
		{ href: '/guidance', label: 'Rules' },
		{ href: '/safety', label: 'Safety' },
		{ href: '/stack', label: 'Stack' }
	];
</script>

<div class="shell">
	<header class="topbar">
		<a class="brand" href="/">Steward Kit <span>4-in-1 charity toolkit</span></a>
		<nav aria-label="Modules">
			{#each links as link}
				<a
					href={link.href}
					aria-current={page.url.pathname === link.href ? 'page' : undefined}
				>
					{link.label}
				</a>
			{/each}
		</nav>
	</header>
	{@render children()}
	<footer class="site-foot">
		<p>
			Hack day demo · public / made-up data only ·
			<a href="https://github.com/poteris-hackday-projects/hd1-charity-toolkit">source</a>
		</p>
	</footer>
</div>
