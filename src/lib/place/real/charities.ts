/**
 * Real London charities for the Place frontend, read from static JSON in /place/data/charities/
 * (exported by scripts/place/export_charities.py from the Charity Commission register extract of
 * 2026-12-04, UK-CAT and postcodes.io).
 *
 * Coordinates are the registered (contact) address postcode centroid. That address is often a head
 * office, trustee or accountant address and is never a service location: say so wherever it is shown.
 *
 * Every function takes an optional `fetchFn` (pass SvelteKit's `fetch` in load functions). Nothing is
 * fetched at import time. Responses are cached in memory per URL; a failed request is not cached.
 */
import { LONDON_BOROUGHS } from '../boroughs.js';
import type { Provenance } from '../types.js';

export const CHARITIES_DATA_BASE = '/place/data/charities';

/** How lat/lng were derived. Always the registered address, never a service location. */
export type CharityLocationKind = 'registered_address';

/** A charity whose registered address is in a London borough (one row of a by-borough shard). */
export type CharitySummary = {
	/** Charity Commission registered charity number, as a string (matches `CharityRef.number`). */
	number: string;
	name: string;
	/** Latest reported annual income in pounds. null = not reported (a reported 0 stays 0). */
	income: number | null;
	/** Registered address postcode centroid (WGS84). null when the postcode was not geocoded. */
	lat: number | null;
	lng: number | null;
	location_kind: CharityLocationKind;
	/** Area of operation includes Throughout England (and Wales). null when no area is listed. */
	national_flag: boolean | null;
	/** E09 code of the borough of the registered address. */
	registered_borough: string;
};

/** A charity found by `getCharitiesNear`: always geocoded, with its distance from the search point. */
export type CharityNear = Omit<CharitySummary, 'lat' | 'lng'> & {
	lat: number;
	lng: number;
	/** Great-circle distance in km from the search point to the registered address postcode centroid. */
	distance_km: number;
};

export type UkcatTag = { code: string; tag: string };

/**
 * `trustee_id`: same Charity Commission trustee ID on both boards (high confidence).
 * `name_match`: same normalised trustee name under different IDs (lower confidence; can be two people).
 */
export type SharedTrusteeMethod = 'trustee_id' | 'name_match';

/** Counts only: trustee names and IDs are never published. A pair can appear once per method. */
export type SharedTrusteeLink = {
	other_number: string;
	count: number;
	method: SharedTrusteeMethod;
};

export type CharityProfile = {
	number: string;
	name: string;
	/** Latest reported annual income in pounds. null = not reported. */
	income: number | null;
	/** E09 code of the registered address borough; null when it is outside London or unresolved. */
	registered_borough: string | null;
	/** Registered address postcode centroid (WGS84); null when not geocoded. Not a service location. */
	lat: number | null;
	lng: number | null;
	location_kind: CharityLocationKind;
	/** London boroughs (E09 codes) explicitly listed in the self-declared area of operation. */
	areas: string[];
	/** Area of operation includes Throughout London. null when no area is listed. */
	throughout_london: boolean | null;
	/** Area of operation includes Throughout England (and Wales). null when no area is listed. */
	national: boolean | null;
	/** UK-CAT tags (modelled), all levels, sorted by code. Empty when the charity has no tag. */
	ukcat: UkcatTag[];
	/** Other London charities sharing trustees, `trustee_id` links first, then by count. */
	shared_trustees: SharedTrusteeLink[];
};

export type UkcatCategory = {
	/** Two-letter UK-CAT top-level code, e.g. `HE`. */
	code: string;
	name: string;
	/** London charities (whole export) with at least one tag in this category. */
	charities: number;
};

/**
 * Charities declaring a borough in their area of operation. Counts are distinct charities and always
 * ship with their borough denominators. A charity can be in several categories.
 */
export type BoroughProvision = {
	borough: string;
	borough_name: string;
	/** UK-CAT top-level code, or null for all charities whatever their category. */
	category: string | null;
	category_name: string | null;
	/** Lists this borough; excludes national and Throughout London charities. */
	local: number;
	/** Lists this borough, or operates Throughout London, or is national (London-linked only). */
	all: number;
	/** Denominator for `local`: every local charity in the borough, tagged or not. */
	local_total: number;
	/** Denominator for `all`: every charity in the `all` definition for the borough, tagged or not. */
	all_total: number;
};

export type CharitiesBoroughIndex = {
	code: string;
	name: string;
	/** Charities whose registered address is in the borough. */
	charities: number;
	geocoded: number;
	/** [minLat, minLng, maxLat, maxLng] of the geocoded registered addresses; null when none. */
	bbox: [number, number, number, number] | null;
};

export type CharitiesIndex = {
	as_of: string;
	boroughs: CharitiesBoroughIndex[];
	profile_shards: number;
	totals: {
		london_charities: number;
		registered_in_london_borough: number;
		not_registered_in_london_borough: number;
	};
};

// ---------------------------------------------------------------- file shapes

type Table<Row extends unknown[]> = { columns: string[]; rows: Row[] };

type IndexFile = {
	as_of: string;
	columns: string[];
	boroughs: Table<[string, string, number, number, [number, number, number, number] | null]>;
	profile_shards: number;
	totals: CharitiesIndex['totals'];
};

type BoroughShardFile = Table<unknown[]> & { borough: string };

type ProfileFile = Record<
	string,
	{
		name: string;
		income: number | null;
		registered_borough: string | null;
		lat: number | null;
		lng: number | null;
		areas: string[];
		throughout_london: boolean | null;
		national: boolean | null;
		ukcat: [string, string][];
		shared_trustees: [number, number, SharedTrusteeMethod][];
	}
>;

type ProvisionFile = Table<[string, string, number, number]> & {
	as_of: string;
	totals: Table<[string, number, number, number, number]>;
	categories: Table<[string, string, number]>;
};

// ---------------------------------------------------------------- fetching and cache

const cache = new Map<string, Promise<unknown>>();

/** Drop every cached response (tests, or after the data is republished). */
export function clearCharitiesCache(): void {
	cache.clear();
}

function getJson<T>(path: string, fetchFn: typeof fetch): Promise<T> {
	const url = `${CHARITIES_DATA_BASE}/${path}`;
	let p = cache.get(url) as Promise<T> | undefined;
	if (!p) {
		p = (async () => {
			const res = await fetchFn(url);
			if (!res.ok) throw new Error(`Could not load ${url}: HTTP ${res.status}`);
			return (await res.json()) as T;
		})();
		cache.set(url, p);
		p.catch(() => {
			if (cache.get(url) === p) cache.delete(url);
		});
	}
	return p;
}

function columnIndex(columns: string[], names: readonly string[], file: string): number[] {
	return names.map((name) => {
		const i = columns.indexOf(name);
		if (i < 0) throw new Error(`${file}: missing column ${name}`);
		return i;
	});
}

const BOROUGH_CODES = new Set(LONDON_BOROUGHS.map((b) => b.code));
const BOROUGH_NAMES = new Map(LONDON_BOROUGHS.map((b) => [b.code, b.name]));
const ROW_COLUMNS = ['number', 'name', 'income', 'lat', 'lng', 'national_flag'] as const;

// ---------------------------------------------------------------- public API

/** Borough shard list with counts and bounding boxes of registered addresses. */
export async function getCharitiesIndex(fetchFn: typeof fetch = fetch): Promise<CharitiesIndex> {
	const f = await getJson<IndexFile>('index.json', fetchFn);
	const [code, name, charities, geocoded, bbox] = columnIndex(
		f.boroughs.columns,
		['code', 'name', 'charities', 'geocoded', 'bbox'],
		'index.json'
	);
	return {
		as_of: f.as_of,
		boroughs: f.boroughs.rows.map((r) => ({
			code: r[code] as string,
			name: r[name] as string,
			charities: r[charities] as number,
			geocoded: r[geocoded] as number,
			bbox: (r[bbox] as CharitiesBoroughIndex['bbox']) ?? null
		})),
		profile_shards: f.profile_shards,
		totals: { ...f.totals }
	};
}

/**
 * Charities whose registered address is in the borough (E09 code), sorted by charity number.
 * Returns [] for a code that is not a London borough, without fetching.
 */
export async function getCharitiesInBorough(
	code: string,
	fetchFn: typeof fetch = fetch
): Promise<CharitySummary[]> {
	const c = code.trim().toUpperCase();
	if (!BOROUGH_CODES.has(c)) return [];
	const path = `by-borough/${c}.json`;
	const f = await getJson<BoroughShardFile>(path, fetchFn);
	const [num, name, income, lat, lng, national] = columnIndex(f.columns, ROW_COLUMNS, path);
	return f.rows.map((r) => ({
		number: String(r[num]),
		name: r[name] as string,
		income: (r[income] as number | null) ?? null,
		lat: (r[lat] as number | null) ?? null,
		lng: (r[lng] as number | null) ?? null,
		location_kind: 'registered_address',
		national_flag: (r[national] as boolean | null) ?? null,
		registered_borough: f.borough ?? c
	}));
}

const EARTH_RADIUS_KM = 6371.0088;

/** Great-circle distance in km. */
export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
	const rad = Math.PI / 180;
	const dLat = (lat2 - lat1) * rad;
	const dLng = (lng2 - lng1) * rad;
	const a =
		Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLng / 2) ** 2;
	return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(a)));
}

function bboxDistanceKm(lat: number, lng: number, bbox: [number, number, number, number]): number {
	const [minLat, minLng, maxLat, maxLng] = bbox;
	const cLat = Math.min(Math.max(lat, minLat), maxLat);
	const cLng = Math.min(Math.max(lng, minLng), maxLng);
	return haversineKm(lat, lng, cLat, cLng);
}

/**
 * Charities registered (contact address postcode centroid) within `radiusKm` of a point, nearest
 * first. Only charities registered in a London borough and geocoded are searched. Fetches only the
 * borough shards whose bounding box comes within the radius.
 */
export async function getCharitiesNear(
	lat: number,
	lng: number,
	radiusKm: number,
	fetchFn: typeof fetch = fetch
): Promise<CharityNear[]> {
	if (!Number.isFinite(lat) || lat < -90 || lat > 90)
		throw new RangeError(`Invalid latitude ${lat}`);
	if (!Number.isFinite(lng) || lng < -180 || lng > 180)
		throw new RangeError(`Invalid longitude ${lng}`);
	if (!Number.isFinite(radiusKm) || radiusKm < 0)
		throw new RangeError(`Invalid radius ${radiusKm}`);

	const index = await getCharitiesIndex(fetchFn);
	// Small slack: the clamped bbox point is not exactly the nearest point on a sphere.
	const slack = radiusKm * 1.01 + 0.01;
	const codes = index.boroughs
		.filter((b) => b.bbox && bboxDistanceKm(lat, lng, b.bbox) <= slack)
		.map((b) => b.code);
	const shards = await Promise.all(codes.map((c) => getCharitiesInBorough(c, fetchFn)));

	const out: CharityNear[] = [];
	for (const rows of shards) {
		for (const r of rows) {
			if (r.lat === null || r.lng === null) continue;
			const d = haversineKm(lat, lng, r.lat, r.lng);
			if (d <= radiusKm) out.push({ ...r, lat: r.lat, lng: r.lng, distance_km: d });
		}
	}
	out.sort((a, b) => a.distance_km - b.distance_km || Number(a.number) - Number(b.number));
	return out;
}

function normaliseNumber(number: string | number): number | null {
	const n = typeof number === 'number' ? number : /^\s*\d+\s*$/.test(number) ? Number(number) : NaN;
	return Number.isSafeInteger(n) && n > 0 ? n : null;
}

/**
 * Profile of one London charity: area of operation, UK-CAT tags and shared-trustee counts.
 * Returns null when the number is invalid or not a London charity in this export.
 */
export async function getCharityProfile(
	number: string | number,
	fetchFn: typeof fetch = fetch
): Promise<CharityProfile | null> {
	const n = normaliseNumber(number);
	if (n === null) return null;
	const shard = String(n % 100).padStart(2, '0');
	const f = await getJson<ProfileFile>(`profiles/${shard}.json`, fetchFn);
	const key = String(n);
	if (!Object.hasOwn(f, key)) return null;
	const p = f[key];
	return {
		number: key,
		name: p.name,
		income: p.income ?? null,
		registered_borough: p.registered_borough ?? null,
		lat: p.lat ?? null,
		lng: p.lng ?? null,
		location_kind: 'registered_address',
		areas: [...(p.areas ?? [])],
		throughout_london: p.throughout_london ?? null,
		national: p.national ?? null,
		ukcat: (p.ukcat ?? []).map(([code, tag]) => ({ code, tag })),
		shared_trustees: (p.shared_trustees ?? []).map(([other, count, method]) => ({
			other_number: String(other),
			count,
			method
		}))
	};
}

/** UK-CAT top-level categories, sorted by code. */
export async function listUkcatCategories(fetchFn: typeof fetch = fetch): Promise<UkcatCategory[]> {
	const f = await getJson<ProvisionFile>('provision.json', fetchFn);
	const [code, name, charities] = columnIndex(
		f.categories.columns,
		['code', 'name', 'charities'],
		'provision.json categories'
	);
	return f.categories.rows.map((r) => ({
		code: r[code] as string,
		name: r[name] as string,
		charities: r[charities] as number
	}));
}

/**
 * One row per London borough (sorted by code). With a UK-CAT top-level `category` (e.g. `HE`), counts
 * charities tagged in that category; without one, counts all charities (category null). An unknown
 * category returns [].
 */
export async function getBoroughProvision(
	category?: string | null,
	fetchFn: typeof fetch = fetch
): Promise<BoroughProvision[]> {
	const f = await getJson<ProvisionFile>('provision.json', fetchFn);
	const [tb, tLocal, tAll] = columnIndex(
		f.totals.columns,
		['borough', 'local_total', 'all_total'],
		'provision.json totals'
	);
	const totals = new Map(
		f.totals.rows.map((r) => [
			r[tb] as string,
			{ local: r[tLocal] as number, all: r[tAll] as number }
		])
	);
	const name = (code: string) => BOROUGH_NAMES.get(code) ?? code;
	const cat = category?.trim().toUpperCase() || null;

	if (cat === null) {
		return [...totals.entries()]
			.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
			.map(([borough, t]) => ({
				borough,
				borough_name: name(borough),
				category: null,
				category_name: null,
				local: t.local,
				all: t.all,
				local_total: t.local,
				all_total: t.all
			}));
	}

	const categories = await listUkcatCategories(fetchFn);
	const catName = categories.find((c) => c.code === cat)?.name;
	if (catName === undefined) return [];
	const [b, c, local, all] = columnIndex(
		f.columns,
		['borough', 'category', 'local', 'all'],
		'provision.json'
	);
	return f.rows
		.filter((r) => r[c] === cat)
		.map((r) => {
			const borough = r[b] as string;
			const t = totals.get(borough);
			if (!t) throw new Error(`provision.json: no totals for ${borough}`);
			return {
				borough,
				borough_name: name(borough),
				category: cat,
				category_name: catName,
				local: r[local] as number,
				all: r[all] as number,
				local_total: t.local,
				all_total: t.all
			};
		})
		.sort((x, y) => (x.borough < y.borough ? -1 : x.borough > y.borough ? 1 : 0));
}

/** Provenance for every source in the charities data (register, registered address, UK-CAT, trustees, provision). */
export async function provenance(fetchFn: typeof fetch = fetch): Promise<Provenance[]> {
	const f = await getJson<Provenance[]>('provenance.json', fetchFn);
	return f.map((p) => ({ ...p }));
}
