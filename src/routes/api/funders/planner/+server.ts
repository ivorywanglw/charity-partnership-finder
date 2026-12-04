import { json } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import { TAVILY_API_KEY } from '$app/env/private';
import { loadFundingPlanner } from '#lib/server/funding-planner.ts';

export async function GET({ url }: { url: URL }) {
	const headers = { 'cache-control': 'no-store' };
	if (url.search.length > 16_384)
		return json({ error: 'The funding context is too large.' }, { status: 400, headers });
	return json(await loadFundingPlanner(env.DB, url.searchParams, Boolean(TAVILY_API_KEY)), {
		headers
	});
}
