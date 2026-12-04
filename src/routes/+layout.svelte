<script lang="ts">
	import '../app.css';
	import { page } from '$app/state';

	let { children } = $props();

	const links = [
		{ href: '/', label: 'Home' },
		{ href: '/peers', label: 'Peers' },
		{ href: '/grants', label: 'Grants' },
		{ href: '/guidance', label: 'Rules' },
		{ href: '/safety', label: 'Safety' },
		{ href: '/stack', label: 'Stack' }
	];
</script>

<div class="shell">
	<header class="topbar">
		<a class="brand" href="/">
			<span class="brand-name">Steward Kit</span>
			<span class="brand-tag">Peers · Rules · Safety · Stack</span>
		</a>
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

	<main>
		{@render children()}
	</main>

	<footer class="site-foot">
		<p>
			Hack day demo · public / made-up data only ·
			<a href="https://github.com/poteris-hackday-projects/hd1-charity-toolkit">source</a>
		</p>
	</footer>
</div>
