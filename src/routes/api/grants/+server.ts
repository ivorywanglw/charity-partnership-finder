import { json } from '@sveltejs/kit';
import { env } from 'cloudflare:workers';
import { libraryQuery, searchLibrary } from '#lib/server/grant-library.ts';

export async function GET({ url }: { url: URL }) {
	try {
		libraryQuery(url.searchParams);
	} catch (problem) {
		return json({ error: (problem as Error).message }, { status: 400 });
	}
	const db = env.DB as D1Database | undefined;
	if (!db) return json({ error: 'Grant library database is not connected.' }, { status: 503 });
	const result = await searchLibrary(db, url.searchParams);
	if (!result)
		return json(
			{ error: 'The larger grant snapshot has not been imported on this instance.' },
			{ status: 503 }
		);
	return json(result, { headers: { 'cache-control': 'no-store' } });
}
