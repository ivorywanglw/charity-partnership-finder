<svelte:head>
	<title>Steward Kit — Peers, Rules, Safety, Stack</title>
</svelte:head>

<section class="hero">
	<div>
		<p class="eyebrow">Charity Tools Hack Day · Steward Kit</p>
		<h1>Four charity problems. One web tool.</h1>
		<p>
			Built for trustees and managers without a tech team: find peers, separate must-dos from board
			choices, run short cyber and scam checks, and clean up your software stack.
		</p>
	</div>
	<div class="modules" aria-label="Four modules">
		<a class="module" href="/peers">
			<em>01</em>
			<strong>Peers</strong>
			<span>Charity Peer Finder — nearby similar charities for partnership and benchmarking.</span>
		</a>
		<a class="module" href="/guidance">
			<em>02</em>
			<strong>Rules</strong>
			<span>Clear Trustee Guidance + light onboarding — mandatory vs board choices.</span>
		</a>
		<a class="module" href="/safety">
			<em>03</em>
			<strong>Safety</strong>
			<span>Cyber Resilience + Scam Spotter — short actions and an email walkthrough.</span>
		</a>
		<a class="module" href="/stack">
			<em>04</em>
			<strong>Stack</strong>
			<span>Tech Stack Optimiser — overlaps, unused tools, Charity Digital discount prompts.</span>
		</a>
	</div>
</section>

<section class="panel">
	<h2>Problems → what you get</h2>
	<div class="solve-table" role="table" aria-label="Modules and outcomes">
		<div class="solve-row head" role="row">
			<span role="columnheader">Module</span>
			<span role="columnheader">Challenge</span>
			<span role="columnheader">Outcome</span>
		</div>
		<a class="solve-row" role="row" href="/peers">
			<span><strong>Peers</strong></span>
			<span>Charity Peer Finder</span>
			<span>Nearby similar charities for partnership / benchmarking</span>
		</a>
		<a class="solve-row" role="row" href="/guidance">
			<span><strong>Rules</strong></span>
			<span>Clear Trustee Guidance (+ onboarding)</span>
			<span>Mandatory Commission rules vs board choices</span>
		</a>
		<a class="solve-row" role="row" href="/safety">
			<span><strong>Safety</strong></span>
			<span>Cyber Resilience + Scam Spotter</span>
			<span>Trustee actions + volunteer email-check walkthrough</span>
		</a>
		<a class="solve-row" role="row" href="/stack">
			<span><strong>Stack</strong></span>
			<span>Tech Stack Optimiser</span>
			<span>Tool list, overlaps, Charity Digital discounts</span>
		</a>
	</div>
	<p class="notice">
		Uses Find that Charity, postcodes.io, curated plain-English guidance, and the project LLM key for
		explainers / scam checks only inside the running app.
	</p>
</section>
