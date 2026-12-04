import { json } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import { parseFunderRequest, recommendFunders } from '#lib/server/funders.ts';
import { validateOpportunities } from '#lib/funding/opportunities.ts';
import catalogue from '#lib/data/opportunities.json';

const opportunities = validateOpportunities(catalogue);

export async function POST({ request }: { request: Request }) {
	let input;
	try {
		const text = await request.text();
		if (text.length > 8192) throw new Error('Request is too large.');
		input = parseFunderRequest(JSON.parse(text));
	} catch (error) {
		return json({ error: error instanceof SyntaxError ? 'Provide a JSON request.' : String((error as Error).message) }, { status: 400 });
	}
	try {
		const result = await recommendFunders(env.DB, input, opportunities);
		if (!result) return json({ error: 'Funding history is not available yet.' }, { status: 503 });
		return json(result, { headers: { 'cache-control': 'no-store' } });
	} catch (error) {
		console.error('Funder lookup failed', error);
		return json({ error: 'Funding history is temporarily unavailable.' }, { status: 503 });
	}
}
