import type { Opportunity } from '../funding/opportunities.ts';
import {
	parseLiveInput,
	type LiveFundingInput,
	type LiveFundingLead,
	type LiveFundingResponse
} from '../funding/live.ts';

const HOUR = 3_600_000;
const RETAIN = 7 * 24 * HOUR;
const CACHE_VERSION = 'v4';
const EXCLUDED_DOMAINS = [
	'facebook.com',
	'instagram.com',
	'linkedin.com',
	'youtube.com',
	'gofundme.com',
	'justgiving.com',
	'donate.biggive.org',
	'portal.grantsonlinelocal.uk',
	'grantnav.threesixtygiving.org',
	'niassembly.gov.uk',
	'parliament.uk'
];
export class LiveFundingError extends Error {
	status: number;
	constructor(message: string, status = 503) {
		super(message);
		this.status = status;
	}
}
type Fetch = typeof fetch;
type Result = { title?: unknown; url?: unknown; content?: unknown; raw_content?: unknown };
const isRecord = (x: unknown): x is Record<string, unknown> =>
	!!x && typeof x === 'object' && !Array.isArray(x);
const rows = (data: unknown): Result[] =>
	isRecord(data) && Array.isArray(data.results) ? data.results.filter(isRecord) : [];

export function publicSourceUrl(raw: unknown): string | null {
	if (typeof raw !== 'string' || raw.length > 2048) return null;
	try {
		const url = new URL(raw);
		if (
			url.protocol !== 'https:' ||
			url.username ||
			url.password ||
			url.port ||
			!/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/i.test(url.hostname) ||
			/(?:^|\.)(?:localhost|local|internal|test|invalid|example)$/.test(url.hostname)
		)
			return null;
		url.hash = '';
		for (const key of [...url.searchParams.keys()])
			if (/^(utm_|fbclid$|gclid$)/i.test(key)) url.searchParams.delete(key);
		url.pathname = url.pathname.replace(/\/+$/, '') || '/';
		return url.toString();
	} catch {
		return null;
	}
}
function plain(value: unknown, max = 12_000) {
	if (typeof value !== 'string') return '';
	return value
		.slice(0, 100_000)
		.replace(/<\/?[a-zA-Z][^>]*>/g, ' ')
		.replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
		.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
		.replace(/[#*_`|]/g, ' ')
		.replace(/[ \t]+/g, ' ')
		.trim()
		.slice(0, max);
}
export function pageEvidence(content: string): LiveFundingLead['evidence'] {
	const sentences = plain(content)
		.split(/\n+|(?<=[.!?])\s+/)
		.map((s) => s.trim())
		.filter((s) => s.length > 20);
	const topics: [string, RegExp][] = [
		[
			'Application window mentioned',
			/\b(deadline|closing date|applications? (?:are |is |now |currently )*(?:open|closed)|apply by|closes? on)\b/i
		],
		['Funding amount mentioned', /[£€]\s*\d|\bGBP\s*\d/i],
		[
			'Eligibility mentioned',
			/\b(eligib|registered charit|not.for.profit|can apply|who can|must be)/i
		]
	];
	return topics.flatMap(([label, pattern]) => {
		const found = sentences.find((s) => pattern.test(s));
		return found ? [{ label, text: found.slice(0, 320) + (found.length > 320 ? '…' : '') }] : [];
	});
}
function kind(url: string, domains: string[]): LiveFundingLead['sourceKind'] {
	const host = new URL(url).hostname.replace(/^www\./, '');
	if (
		host === 'gov.uk' ||
		host.endsWith('.gov.uk') ||
		host === 'gov.ie' ||
		host.endsWith('.gov.ie')
	)
		return 'government';
	return domains.some((d) => host === d || host.endsWith(`.${d}`)) ? 'known-funder' : 'discovered';
}
export function searchQuery(input: LiveFundingInput) {
	const context = `${input.amount <= 20000 ? 'Small grants' : 'Grants'} for charities in ${input.area} ${input.country}. `;
	return `${context}${input.purpose.slice(0, Math.max(30, 360 - context.length))}. How to apply for funding.`.slice(
		0,
		400
	);
}
async function tavily(
	endpoint: 'search' | 'extract',
	body: object,
	apiKey: string,
	fetcher: Fetch
) {
	let response: Response;
	try {
		response = await fetcher(`https://api.tavily.com/${endpoint}`, {
			method: 'POST',
			headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
			body: JSON.stringify(body),
			signal: AbortSignal.timeout(endpoint === 'search' ? 20_000 : 18_000)
		});
	} catch {
		throw new LiveFundingError('The search service did not respond in time. Try again shortly.');
	}
	// Never return upstream bodies: they can contain account details or echo credentials.
	if (!response.ok)
		throw new LiveFundingError(
			response.status === 429 || response.status === 432 || response.status === 433
				? 'The search service has reached its usage limit. Please try again later.'
				: 'The search service is temporarily unavailable. Reviewed programmes are still available.'
		);
	const text = await response.text();
	if (text.length > 2_000_000)
		throw new LiveFundingError('The search response was too large. Try a more specific purpose.');
	try {
		const data: unknown = JSON.parse(text);
		if (!isRecord(data) || !Array.isArray(data.results)) throw new Error();
		return data;
	} catch {
		throw new LiveFundingError('The search service returned an unreadable response.');
	}
}

export async function discoverFunding(
	input: LiveFundingInput,
	apiKey: string,
	programmes: Opportunity[],
	fetcher: Fetch = fetch,
	now = new Date()
): Promise<LiveFundingResponse> {
	const domains = [
		...new Set(programmes.map((p) => new URL(p.sourceUrl).hostname.replace(/^www\./, '')))
	];
	const query = searchQuery(input);
	const searchOptions = {
		query,
		search_depth: 'basic',
		max_results: 8,
		topic: 'general',
		auto_parameters: false,
		include_answer: false,
		include_raw_content: false,
		include_domains: [...domains, 'find-government-grants.service.gov.uk'],
		include_domains_mode: 'prefer',
		exclude_domains: EXCLUDED_DOMAINS,
		country: input.country === 'Ireland' ? 'ireland' : 'united kingdom'
	};
	const searches = await Promise.allSettled([
		tavily('search', { ...searchOptions, include_domains_mode: 'restrict' }, apiKey, fetcher),
		tavily('search', searchOptions, apiKey, fetcher)
	]);
	const succeeded = searches.filter(
		(s): s is PromiseFulfilledResult<Record<string, unknown>> => s.status === 'fulfilled'
	);
	if (!succeeded.length) throw (searches[0] as PromiseRejectedResult).reason;
	const candidates: { url: string; title: string; excerpt: string }[] = [];
	for (const row of succeeded.flatMap((s) => rows(s.value))) {
		const url = publicSourceUrl(row.url);
		if (!url || candidates.some((c) => c.url === url)) continue;
		const host = new URL(url).hostname.replace(/^www\./, '');
		if (EXCLUDED_DOMAINS.some((d) => host === d || host.endsWith(`.${d}`))) continue;
		if (
			candidates.filter((c) => new URL(c.url).hostname.replace(/^www\./, '') === host).length >= 2
		)
			continue;
		candidates.push({
			url,
			title: plain(row.title, 180) || new URL(url).hostname,
			excerpt: plain(row.content, 420)
		});
	}
	// Keep room for new funders while offering direct pages from known funder websites.
	const known = candidates.filter((c) => kind(c.url, domains) !== 'discovered');
	const discoveries = candidates.filter((c) => kind(c.url, domains) === 'discovered');
	const selected = [...known.slice(0, 3), ...discoveries.slice(0, 2)];
	for (const candidate of candidates)
		if (selected.length < 5 && !selected.includes(candidate)) selected.push(candidate);
	candidates.splice(0, candidates.length, ...selected);
	const extracted = new Map<string, string>();
	if (candidates.length) {
		try {
			const extraction = await tavily(
				'extract',
				{ urls: candidates.map((c) => c.url), extract_depth: 'basic', format: 'text', timeout: 12 },
				apiKey,
				fetcher
			);
			for (const row of rows(extraction)) {
				const url = publicSourceUrl(row.url);
				const content = plain(row.raw_content);
				if (url && candidates.some((c) => c.url === url) && content.length >= 80)
					extracted.set(url, content);
			}
		} catch {
			/* Discovery still helps; failed source reads remain explicitly unverified. */
		}
	}
	const searchedAt = now.toISOString();
	const partial = extracted.size < candidates.length || succeeded.length < searches.length;
	return {
		input,
		query,
		searchedAt,
		expiresAt: new Date(now.getTime() + (partial ? HOUR / 4 : 12 * HOUR)).toISOString(),
		cache: 'fresh',
		notice:
			extracted.size < candidates.length
				? 'Some source pages could not be read. Those cards show search excerpts only.'
				: succeeded.length < searches.length
					? 'Part of the web search was unavailable. Showing the sources that responded.'
					: null,
		results: candidates.map((c) => ({
			...c,
			host: new URL(c.url).hostname.replace(/^www\./, ''),
			sourceKind: kind(c.url, domains),
			pageReadAt: extracted.has(c.url) ? searchedAt : null,
			evidence: extracted.has(c.url) ? pageEvidence(extracted.get(c.url)!) : []
		}))
	};
}

async function prepareStore(db: D1Database) {
	await db
		.prepare(
			'CREATE TABLE IF NOT EXISTS funder_live_search_cache (cache_key TEXT PRIMARY KEY, searched_at TEXT NOT NULL, payload TEXT NOT NULL)'
		)
		.run();
	await db
		.prepare(
			'CREATE TABLE IF NOT EXISTS funder_live_search_usage (window TEXT PRIMARY KEY, used INTEGER NOT NULL)'
		)
		.run();
}
const pending = new Map<string, Promise<LiveFundingResponse>>();
export async function liveFundingSearch(options: {
	db: D1Database;
	apiKey?: string;
	input: unknown;
	programmes: Opportunity[];
	now?: Date;
	fetcher?: Fetch;
}) {
	const input = parseLiveInput(options.input);
	const now = options.now ?? new Date();
	const fingerprint = JSON.stringify([
		CACHE_VERSION,
		input.purpose.toLowerCase(),
		input.country,
		input.area.toLowerCase(),
		input.amount
	]);
	const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(fingerprint));
	const key = Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0')).join('');
	const { db } = options;
	await prepareStore(db);
	const stored = await db
		.prepare('SELECT payload FROM funder_live_search_cache WHERE cache_key = ?')
		.bind(key)
		.first<{ payload: string }>();
	let cached: LiveFundingResponse | null = null;
	try {
		if (stored) {
			const value = JSON.parse(stored.payload) as LiveFundingResponse;
			if (
				Array.isArray(value.results) &&
				Date.parse(value.searchedAt) <= now.getTime() &&
				now.getTime() - Date.parse(value.searchedAt) <= RETAIN
			)
				cached = value;
		}
	} catch {
		/* A damaged cache entry is replaced only after a successful request. */
	}
	if (cached && now.getTime() < Date.parse(cached.expiresAt))
		return { ...cached, input, cache: 'cached' as const };
	const work = async (): Promise<LiveFundingResponse> => {
		try {
			if (!options.apiKey)
				throw new LiveFundingError(
					'Live search is not connected yet. You can still compare reviewed programmes.'
				);
			const window = now.toISOString().slice(0, 13);
			const allowed = await db
				.prepare(
					'INSERT INTO funder_live_search_usage(window, used) VALUES (?, 1) ON CONFLICT(window) DO UPDATE SET used = used + 1 WHERE used < 30 RETURNING used'
				)
				.bind(window)
				.first();
			if (!allowed)
				throw new LiveFundingError(
					'Live search is busy. Please try again next hour; reviewed programmes are still available.',
					429
				);
			const result = await discoverFunding(
				input,
				options.apiKey,
				options.programmes,
				options.fetcher,
				now
			);
			await db
				.prepare(
					'INSERT INTO funder_live_search_cache(cache_key, searched_at, payload) VALUES (?, ?, ?) ON CONFLICT(cache_key) DO UPDATE SET searched_at = excluded.searched_at, payload = excluded.payload'
				)
				.bind(key, result.searchedAt, JSON.stringify(result))
				.run();
			await db
				.prepare('DELETE FROM funder_live_search_cache WHERE searched_at < ?')
				.bind(new Date(now.getTime() - RETAIN).toISOString())
				.run();
			await db
				.prepare('DELETE FROM funder_live_search_usage WHERE window < ?')
				.bind(new Date(now.getTime() - 24 * HOUR).toISOString().slice(0, 13))
				.run();
			return result;
		} catch (error) {
			if (cached)
				return {
					...cached,
					input,
					cache: 'stale',
					notice:
						'Live refresh failed. Showing an earlier search; recheck every application window on the source page.'
				};
			throw error;
		}
	};
	if (pending.has(key)) return pending.get(key)!;
	const promise = work();
	pending.set(key, promise);
	try {
		return await promise;
	} finally {
		pending.delete(key);
	}
}
