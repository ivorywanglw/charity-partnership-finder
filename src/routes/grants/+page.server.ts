import { searchLibrary, libraryQuery } from '#lib/server/grant-library.ts';
import { env } from 'cloudflare:workers';
import rawOpportunities from '#lib/data/opportunities.json';
import { opportunityStatus, validateOpportunities } from '#lib/funding/opportunities.ts';

const opportunities = validateOpportunities(rawOpportunities);

export async function load({ url }: { url: URL }) {
	const tab = url.searchParams.get('tab') === 'awards' ? 'awards' : 'open';
	const q = (url.searchParams.get('q') ?? '').trim().slice(0, 160);
	const status = url.searchParams.get('status') ?? 'open';
	const now = new Date();
	const allProgrammes = opportunities.map((p) => ({
		...p,
		currentStatus: opportunityStatus(p, now)
	}));
	const programmes = allProgrammes.filter(
		(p) =>
			(status === 'all' || p.currentStatus === status) &&
			`${p.title} ${p.funderName ?? ''} ${p.eligibility}`.toLowerCase().includes(q.toLowerCase())
	);
	let library = null;
	let libraryError = '';
	try {
		libraryQuery(url.searchParams);
		if (env.DB)
			library = await searchLibrary(
				env.DB as D1Database,
				tab === 'awards' ? url.searchParams : new URLSearchParams()
			);
		if (!library)
			libraryError = 'The larger award history has not been imported on this instance yet.';
	} catch (problem) {
		libraryError = (problem as Error).message;
	}
	return {
		tab,
		q,
		status,
		programmes,
		now: now.toISOString(),
		library,
		libraryError,
		openProgrammes: allProgrammes.filter((p) => p.currentStatus === 'open').length,
		openFunders: new Set(
			allProgrammes.filter((p) => p.currentStatus === 'open').map((p) => p.funderId)
		).size
	};
}
