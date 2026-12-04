import { fail } from '@sveltejs/kit';
import { findPeers } from '#lib/server/charity.js';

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
			return { name, number, postcode, purpose, ...result };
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
