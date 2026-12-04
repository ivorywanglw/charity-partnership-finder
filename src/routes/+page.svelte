<svelte:head>
	<title>Steward Kit — Peers, Funders, Rules, Safety, Stack</title>
</svelte:head>

<section class="hero">
	<div class="hero-copy">
		<p class="eyebrow">Steward Kit</p>
		<h1>Five jobs. One calm place.</h1>
		<p>
			For trustees and managers without a tech team — find peers and potential funders, separate must-dos from board
			choices, check cyber risk, and tidy your software stack.
		</p>
	</div>

	<nav class="modules" aria-label="Open a module">
		<a class="module" href="/peers">
			<em>01 Peers</em>
			<strong>Find similar charities</strong>
			<span>Nearby organisations for partnership and benchmarking.</span>
		</a>
		<a class="module" href="/funders">
			<em>Funders</em>
			<strong>Fund your next project</strong>
			<span>Programmes that fit your plans, with evidence and next steps.</span>
		</a>
		<a class="module" href="/guidance">
			<em>02 Rules</em>
			<strong>Must do vs can decide</strong>
			<span>Commission requirements, board choices, light onboarding.</span>
		</a>
		<a class="module" href="/safety">
			<em>03 Safety</em>
			<strong>Cyber + scam checks</strong>
			<span>Five trustee actions and a volunteer email walkthrough.</span>
		</a>
		<a class="module" href="/stack">
			<em>04 Stack</em>
			<strong>Spot tool overlap</strong>
			<span>Duplicates, watch-outs, and nonprofit discount prompts.</span>
		</a>
	</nav>
</section>

<style>
	.modules { grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr)); }
</style>
