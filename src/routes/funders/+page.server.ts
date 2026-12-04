import { env } from 'cloudflare:workers';
import { TAVILY_API_KEY } from '$app/env/private';
import { loadFundingPlanner } from '#lib/server/funding-planner.ts';

export async function load({ url }: { url: URL }) {
	return loadFundingPlanner(env.DB, url.searchParams, Boolean(TAVILY_API_KEY));
}
