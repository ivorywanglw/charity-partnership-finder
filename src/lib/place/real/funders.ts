/**
 * Historical funders per London charity: real data, served as static JSON.
 *
 * Source: the GrantNav London regional export (360Giving, CC BY-SA 4.0; each publisher's own
 * licence is listed in `publisherLicences()`), limited to GBP awards to organisation recipients
 * whose canonical id is GB-CHC-<n> for a registered London charity. Individual recipients are
 * never included. Built by `scripts/place/export_funders.py` into `static/place/data/funders/`.
 *
 * This is a stop-gap with no D1 import and no Worker API. The app's D1 grant library (the funder
 * module: `src/lib/server/grant-library.ts` and `src/lib/server/funders.ts`) is the end-to-end
 * source later; it applies the same row rules and five-year window, so swap these calls for it then.
 *
 * Every function takes an optional `fetchFn` (pass SvelteKit's `fetch` in a load function).
 * Nothing is fetched at import time, so the module is safe to import during SSR. Responses are
 * cached in memory per file; a failed request is not cached.
 *
 * Absence is not evidence of no funding: GrantNav only covers funders that publish 360Giving data.
 */
import type { Provenance } from '../types.js';

const BASE = '/place/data/funders';

/** `5y`: awards in the five years up to the export date. `all`: every award date in the export. */
export type FunderWindow = '5y' | 'all';

/** One funder's documented awards to one charity. Counts and amounts are real zeros, never missing. */
export type FunderLink = {
	funderId: string;
	/** Null only when the funder id is not in funders.json. */
	funderName: string | null;
	grants5y: number;
	amount5yGbp: number;
	grantsAll: number;
	amountAllGbp: number;
	/** Award years over all years (the charity has at least one award from this funder). */
	firstYear: number;
	lastYear: number;
};

export type FunderSide = { grants: number; amountGbp: number };

/** A funder that has documented awards to both charities in the chosen window. */
export type SharedFunder = {
	funderId: string;
	funderName: string | null;
	status: 'documented';
	window: FunderWindow;
	a: FunderSide;
	b: FunderSide;
	/** a + b, for ranking. */
	grants: number;
	amountGbp: number;
};

export type FundersIndex = {
	as_of: string;
	columns: string[];
	currency: 'GBP';
	shard: { key: string; path: string; count: number };
	source_sha256: string;
	statistics: Record<string, number>;
	windows: Record<FunderWindow, { start: string | null; end_exclusive: string; label: string }>;
};

export type PublisherLicence = {
	publisher: string;
	licenceUrl: string;
	/** Awards kept from this publisher under this licence. */
	awards: number;
	funderIds: string[];
};

type Shard = { columns: string[]; recipients: Record<string, (string | number)[][]> };
type Table = { columns: string[]; rows: unknown[][] };

const REQUIRED = [
	'funder_id',
	'grants_5y',
	'amount_5y_gbp',
	'grants_all',
	'amount_all_gbp',
	'first_year',
	'last_year'
] as const;

const cache = new Map<string, Promise<unknown>>();

/** Forget cached responses (tests, or after a data refresh). */
export function clearFundersCache(): void {
	cache.clear();
}

function load<T>(path: string, fetchFn: typeof fetch): Promise<T> {
	let pending = cache.get(path) as Promise<T> | undefined;
	if (!pending) {
		pending = fetchFn(`${BASE}/${path}`).then(async (response) => {
			if (!response.ok) throw new Error(`Funders data ${path}: HTTP ${response.status}`);
			return (await response.json()) as T;
		});
		cache.set(path, pending);
		pending.catch(() => {
			if (cache.get(path) === pending) cache.delete(path);
		});
	}
	return pending;
}

/** The registered charity number in `GB-CHC-<n>` or a bare `<n>`, or null when it is not one. */
export function charityNumber(charityId: string): number | null {
	const match = /^(?:GB-CHC-)?0*([1-9][0-9]{0,7})$/i.exec(charityId.trim());
	return match ? Number(match[1]) : null;
}

/** The two-digit shard key (charity number modulo 100), or null for an invalid id. */
export function shardKey(charityId: string): string | null {
	const n = charityNumber(charityId);
	return n === null ? null : String(n % 100).padStart(2, '0');
}

export function fundersIndex(fetchFn: typeof fetch = fetch): Promise<FundersIndex> {
	return load<FundersIndex>('index.json', fetchFn);
}

function funderNames(fetchFn: typeof fetch): Promise<Record<string, string>> {
	return load<Record<string, string>>('funders.json', fetchFn);
}

/** The funder's name, or null when the id is unknown. */
export async function funderName(
	funderId: string,
	fetchFn: typeof fetch = fetch
): Promise<string | null> {
	const names = await funderNames(fetchFn);
	return Object.hasOwn(names, funderId) ? names[funderId] : null;
}

/**
 * Funders with documented awards to a London charity, most grants in the last five years first.
 * Returns null when `charityId` is not a charity number, and [] when the export has no award to it.
 */
export async function getFunders(
	charityId: string,
	fetchFn: typeof fetch = fetch
): Promise<FunderLink[] | null> {
	const n = charityNumber(charityId);
	if (n === null) return null;
	const key = String(n % 100).padStart(2, '0');
	const [shard, names] = await Promise.all([
		load<Shard>(`by-recipient/${key}.json`, fetchFn),
		funderNames(fetchFn)
	]);
	const at = Object.fromEntries(shard.columns.map((column, i) => [column, i]));
	for (const column of REQUIRED) {
		if (!(column in at)) throw new Error(`Funders shard ${key} has no ${column} column`);
	}
	const rows = Object.hasOwn(shard.recipients, `GB-CHC-${n}`)
		? shard.recipients[`GB-CHC-${n}`]
		: [];
	return rows.map((row) => {
		const funderId = String(row[at.funder_id]);
		return {
			funderId,
			funderName: Object.hasOwn(names, funderId) ? names[funderId] : null,
			grants5y: Number(row[at.grants_5y]),
			amount5yGbp: Number(row[at.amount_5y_gbp]),
			grantsAll: Number(row[at.grants_all]),
			amountAllGbp: Number(row[at.amount_all_gbp]),
			firstYear: Number(row[at.first_year]),
			lastYear: Number(row[at.last_year])
		};
	});
}

function side(link: FunderLink, window: FunderWindow): FunderSide {
	return window === '5y'
		? { grants: link.grants5y, amountGbp: link.amount5yGbp }
		: { grants: link.grantsAll, amountGbp: link.amountAllGbp };
}

/**
 * Funders that made documented awards to both charities in the window, with each side's count
 * and GBP amount. Ranked by combined grants, then combined amount, then funder id.
 * Returns null when either id is not a charity number.
 */
export async function commonFunders(
	a: string,
	b: string,
	window: FunderWindow = '5y',
	fetchFn: typeof fetch = fetch
): Promise<SharedFunder[] | null> {
	const [left, right] = await Promise.all([getFunders(a, fetchFn), getFunders(b, fetchFn)]);
	if (left === null || right === null) return null;
	const byId = new Map(right.map((link) => [link.funderId, link]));
	const shared: SharedFunder[] = [];
	for (const link of left) {
		const other = byId.get(link.funderId);
		if (!other) continue;
		const sa = side(link, window);
		const sb = side(other, window);
		if (sa.grants < 1 || sb.grants < 1) continue;
		shared.push({
			funderId: link.funderId,
			funderName: link.funderName,
			status: 'documented',
			window,
			a: sa,
			b: sb,
			grants: sa.grants + sb.grants,
			amountGbp: sa.amountGbp + sb.amountGbp
		});
	}
	return shared.sort(
		(x, y) =>
			y.grants - x.grants ||
			y.amountGbp - x.amountGbp ||
			(x.funderId < y.funderId ? -1 : x.funderId > y.funderId ? 1 : 0)
	);
}

/** Publisher licences of the awards kept (GrantNav retains each publisher's own licence). */
export async function publisherLicences(
	fetchFn: typeof fetch = fetch
): Promise<PublisherLicence[]> {
	const table = await load<Table>('licences.json', fetchFn);
	const at = Object.fromEntries(table.columns.map((column, i) => [column, i]));
	return table.rows.map((row) => ({
		publisher: String(row[at.publisher]),
		licenceUrl: String(row[at.licence_url]),
		awards: Number(row[at.awards]),
		funderIds: (row[at.funder_ids] as string[]).slice()
	}));
}

/** Sources and licences for everything this module returns. */
export function provenance(fetchFn: typeof fetch = fetch): Promise<Provenance[]> {
	return load<Provenance[]>('provenance.json', fetchFn);
}
