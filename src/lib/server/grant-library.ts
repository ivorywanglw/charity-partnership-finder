export interface LibraryMeta {
	table: string;
	observedThrough: string;
	sourceUrl: string;
	attribution: string;
	scope: string;
	statistics: { awards: number; funders: number; recipients: number; downloadedRows: number };
}

export interface LibraryAward {
	id: string;
	recipient_id: string;
	recipient_name: string;
	funder_id: string;
	funder_name: string;
	award_date: string;
	amount: number;
	currency: string;
	title: string;
	description: string;
	programme: string;
	source_url: string;
	publisher: string;
	licence: string;
	data_source: string;
}

export function libraryQuery(params: URLSearchParams) {
	const q = (params.get('q') ?? '').trim().slice(0, 160);
	const tokens = q.match(/[\p{L}\p{N}]+/gu)?.slice(0, 8) ?? [];
	const search = tokens.map((word) => `"${word}"*`).join(' AND ');
	const year = params.get('year') ?? '';
	if (year && !/^(19|20)\d{2}$/.test(year)) throw new Error('Choose a year between 1900 and 2099.');
	const page = Number(params.get('page') ?? '1');
	if (!Number.isInteger(page) || page < 1 || page > 10000) throw new Error('Invalid page number.');
	if (q && !tokens.length) throw new Error('Enter a word or organisation name.');
	return { q, search, year, page, limit: 25 };
}

export async function searchLibrary(db: D1Database, params: URLSearchParams) {
	const query = libraryQuery(params);
	let stored: { value: string } | null;
	try {
		stored = await db.prepare("SELECT value FROM grant_library_meta WHERE key = 'active'").first();
	} catch (error) {
		if (String(error).includes('no such table')) return null;
		throw error;
	}
	if (!stored) return null;
	const meta = JSON.parse(stored.value) as LibraryMeta;
	if (!/^grant_library_[a-f0-9]{16}$/.test(meta.table))
		throw new Error('Invalid library snapshot.');
	const table = meta.table;
	const where: string[] = [];
	const bindings: string[] = [];
	if (query.search) {
		where.push(`${table}_fts MATCH ?`);
		bindings.push(query.search);
	}
	if (query.year) {
		where.push('a.award_date >= ? AND a.award_date < ?');
		bindings.push(`${query.year}-01-01`, `${Number(query.year) + 1}-01-01`);
	}
	const from = `${table} a ${query.search ? `JOIN ${table}_fts ON ${table}_fts.rowid = a.rowid` : ''}`;
	const conditions = where.length ? `WHERE ${where.join(' AND ')}` : '';
	const [count, awards] = await Promise.all([
		db
			.prepare(`SELECT COUNT(*) AS total FROM ${from} ${conditions}`)
			.bind(...bindings)
			.first<{ total: number }>(),
		db
			.prepare(
				`SELECT a.* FROM ${from} ${conditions} ORDER BY a.award_date DESC, a.id LIMIT ? OFFSET ?`
			)
			.bind(...bindings, query.limit, (query.page - 1) * query.limit)
			.all<LibraryAward>()
	]);
	return {
		meta,
		query: { q: query.q, year: query.year, page: query.page, limit: query.limit },
		total: count?.total ?? 0,
		awards: awards.results
	};
}
