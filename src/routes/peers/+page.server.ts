import { fail } from '@sveltejs/kit';
import { findPeers } from '#lib/server/charity.js';
import { env } from 'cloudflare:workers';
import { recommendFunders } from '#lib/server/funders.ts';
import { validateOpportunities } from '#lib/funding/opportunities.ts';
import catalogue from '#lib/data/opportunities.json';

const opportunities = validateOpportunities(catalogue);

export const actions = {
	default: async ({ request }) => {
		const data = await request.formData();
		const name = String(data.get('name') ?? '').trim();
		const number = String(data.get('number') ?? '').trim();
		const postcode = String(data.get('postcode') ?? '').trim();
		const purpose = String(data.get('purpose') ?? '').trim();

		if (!name && !number && !postcode && !purpose) {
			return fail(400, {
				name,
				number,
				postcode,
				purpose,
				error: 'Enter a charity name/number, or a purpose and postcode.'
			});
		}

		try {
			const result = await findPeers({ name, number, postcode, purpose });
			let funding = null;
			let fundingUnavailable = false;
			if (result.peers.length) {
				try {
					funding = await recommendFunders(env.DB, {
						charityId: result.focus?.id,
						peerIds: result.peers.map((peer) => peer.id)
					}, opportunities);
					fundingUnavailable = funding === null;
				} catch (error) {
					console.error('Funder lookup failed', error);
					fundingUnavailable = true;
				}
			}
			return { name, number, postcode, purpose, ...result, funding, fundingUnavailable };
		} catch (e) {
			console.error(e);
			return fail(502, {
				name,
				number,
				postcode,
				purpose,
				error: (e as Error).message || 'Lookup failed'
			});
		}
	}
};
