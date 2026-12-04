import { json } from '@sveltejs/kit';
import { lookupByNumber } from '#lib/server/charity.js';
import type { RequestHandler } from './$types.js';

export const GET: RequestHandler = async ({ url, locals }) => {
	if (!locals.user) return json({ error: 'Unauthorized' }, { status: 401 });

	const number = (url.searchParams.get('number') ?? '').trim();
	const countryParam = url.searchParams.get('country') ?? 'ew';
	const country = (['ew', 'sc', 'ni'].includes(countryParam) ? countryParam : 'ew') as
		| 'ew'
		| 'sc'
		| 'ni';

	if (!number) return json({ error: 'Provide a charity number' }, { status: 400 });

	const charity = await lookupByNumber(number, country);
	if (!charity) return json({ error: 'Charity not found' }, { status: 404 });

	return json({
		board: {
			id: charity.id,
			name: charity.name,
			number: charity.number,
			href: charity.href,
			trustees: charity.trustees ?? []
		}
	});
};
