import { json } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import { TAVILY_API_KEY } from '$app/env/private';
import catalogue from '#lib/data/opportunities.json';
import { validateOpportunities } from '#lib/funding/opportunities.ts';
import { parseLiveInput } from '#lib/funding/live.ts';
import { LiveFundingError, liveFundingSearch } from '#lib/server/live-funding.ts';

const programmes = validateOpportunities(catalogue);
export async function POST({ request, url }: { request: Request; url: URL }) {
	const headers = { 'cache-control': 'no-store' };
	if (request.headers.get('origin') && request.headers.get('origin') !== url.origin)
		return json({ error: 'Open live search from this site.' }, { status: 403, headers });
	let input;
	try {
		if (Number(request.headers.get('content-length')) > 16_384)
			throw new Error('Request is too large.');
		const body = await request.text();
		if (body.length > 8192) throw new Error('Request is too large.');
		input = parseLiveInput(JSON.parse(body));
	} catch (error) {
		return json(
			{
				error: error instanceof SyntaxError ? 'Provide a JSON request.' : (error as Error).message
			},
			{ status: 400, headers }
		);
	}
	try {
		return json(
			await liveFundingSearch({ db: env.DB, apiKey: TAVILY_API_KEY, input, programmes }),
			{ headers }
		);
	} catch (error) {
		return json(
			{
				error:
					error instanceof LiveFundingError
						? error.message
						: 'Live search is temporarily unavailable. Try reviewed programmes.'
			},
			{ status: error instanceof LiveFundingError ? error.status : 503, headers }
		);
	}
}
