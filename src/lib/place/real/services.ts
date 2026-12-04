/**
 * Real London service locations (Open Sessions, CC BY 4.0) from static JSON in /place/data/services/.
 * Produced by scripts/place/export_services.py. Public rows only: Connected Kingston and Hounslow Connect
 * listings are never included. Safe to import during SSR: nothing is fetched until a function is called.
 * Pass SvelteKit's `fetch` as `fetchFn` from a load function.
 */
import type { Provenance } from '../types.js';

export const SERVICES_DATA_BASE = '/place/data/services';

/** One service at one London venue. Missing values are null, never 0 or ''. */
export type Service = {
	service_id: string;
	name: string | null;
	/** Null when hidden because it may be a person's name. */
	organisation_name: string | null;
	organisation_website: string | null;
	lat: number | null;
	lng: number | null;
	borough_code: string | null;
	/** Term ids from taxonomy.json (most specific match only), e.g. `activity:football`. */
	taxonomy_terms: string[];
	/** E.g. "Weekly, Sat 09:00–10:00". */
	schedule_summary: string | null;
	url: string | null;
};

export type ServiceNear = Service & { distance_km: number };

export type ServicesData = {
	retrieved_at: string | null;
	caveats: string[];
	services: Service[];
};

export type TaxonomyTerm = {
	id: string;
	term: string;
	parent_id: string | null;
	vocabulary: string;
	/** Services carrying this term or any of its children. */
	n_services: number;
};

export type OrganisationMatchMethod = 'website' | 'name_exact' | 'name_contains' | 'name_tokens';

export type OrganisationMatch = {
	organisation_name: string | null;
	organisation_website: string | null;
	method: OrganisationMatchMethod;
	/** 0–1. Website 0.95, exact normalised name 0.9, containment 0.6, token overlap up to 0.5. */
	confidence: number;
	services: Service[];
};

export type OrganisationQuery = string | { name?: string | null; website?: string | null };

type Fetch = typeof fetch;

const SERVICE_COLUMNS = [
	'service_id',
	'name',
	'organisation_name',
	'organisation_website',
	'lat',
	'lng',
	'borough_code',
	'taxonomy_terms',
	'schedule_summary',
	'url'
] as const;

const TAXONOMY_COLUMNS = ['id', 'term', 'parent_id', 'vocabulary', 'n_services'] as const;

// ------------------------------------------------------------------ fetching with an in-memory promise cache

const cache = new Map<string, Promise<unknown>>();

/** Forget cached files (tests, or after a data refresh). */
export function clearServicesCache(): void {
	cache.clear();
}

function cached<T>(file: string, fetchFn: Fetch, parse: (raw: unknown) => T): Promise<T> {
	const url = `${SERVICES_DATA_BASE}/${file}`;
	let p = cache.get(url) as Promise<T> | undefined;
	if (!p) {
		p = (async () => {
			const res = await fetchFn(url);
			if (!res.ok) throw new Error(`Could not load ${url}: HTTP ${res.status}`);
			return parse(await res.json());
		})();
		cache.set(url, p);
		// A failed load is not cached, so the next call retries.
		p.catch(() => {
			if (cache.get(url) === p) cache.delete(url);
		});
	}
	return p;
}

// ------------------------------------------------------------------ parsing

type Table = { columns: string[]; rows: unknown[][] };

function asTable(
	raw: unknown,
	required: readonly string[],
	file: string
): Table & Record<string, unknown> {
	if (!raw || typeof raw !== 'object') throw new Error(`${file}: not an object`);
	const t = raw as Record<string, unknown>;
	if (!Array.isArray(t.columns) || !Array.isArray(t.rows))
		throw new Error(`${file}: missing columns or rows`);
	const missing = required.filter((c) => !(t.columns as unknown[]).includes(c));
	if (missing.length) throw new Error(`${file}: missing columns ${missing.join(', ')}`);
	return t as Table & Record<string, unknown>;
}

const str = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

function parseServices(raw: unknown): ServicesData {
	const t = asTable(raw, SERVICE_COLUMNS, 'services.json');
	const ix = Object.fromEntries(SERVICE_COLUMNS.map((c) => [c, t.columns.indexOf(c)])) as Record<
		(typeof SERVICE_COLUMNS)[number],
		number
	>;
	const services: Service[] = [];
	for (const row of t.rows) {
		const id = str(row[ix.service_id]);
		if (!id) continue;
		const terms = row[ix.taxonomy_terms];
		services.push({
			service_id: id,
			name: str(row[ix.name]),
			organisation_name: str(row[ix.organisation_name]),
			organisation_website: str(row[ix.organisation_website]),
			lat: num(row[ix.lat]),
			lng: num(row[ix.lng]),
			borough_code: str(row[ix.borough_code]),
			taxonomy_terms: Array.isArray(terms)
				? terms.filter((x): x is string => typeof x === 'string')
				: [],
			schedule_summary: str(row[ix.schedule_summary]),
			url: str(row[ix.url])
		});
	}
	return {
		retrieved_at: str(t.retrieved_at),
		caveats: Array.isArray(t.caveats)
			? t.caveats.filter((x): x is string => typeof x === 'string')
			: [],
		services
	};
}

function parseTaxonomy(raw: unknown): TaxonomyTerm[] {
	const t = asTable(raw, TAXONOMY_COLUMNS, 'taxonomy.json');
	const ix = Object.fromEntries(TAXONOMY_COLUMNS.map((c) => [c, t.columns.indexOf(c)])) as Record<
		(typeof TAXONOMY_COLUMNS)[number],
		number
	>;
	const out: TaxonomyTerm[] = [];
	for (const row of t.rows) {
		const id = str(row[ix.id]);
		if (!id) continue;
		out.push({
			id,
			term: str(row[ix.term]) ?? id,
			parent_id: str(row[ix.parent_id]),
			vocabulary: str(row[ix.vocabulary]) ?? id.split(':')[0],
			n_services: num(row[ix.n_services]) ?? 0
		});
	}
	return out;
}

function parseProvenance(raw: unknown): Provenance[] {
	if (!Array.isArray(raw)) throw new Error('provenance.json: not an array');
	return raw as Provenance[];
}

// ------------------------------------------------------------------ public loaders

/** All public services with the file's caveats. */
export function loadServices(fetchFn: Fetch = fetch): Promise<ServicesData> {
	return cached('services.json', fetchFn, parseServices);
}

/** All public services. */
export async function listServices(fetchFn: Fetch = fetch): Promise<Service[]> {
	return (await loadServices(fetchFn)).services;
}

/** Activity and audience terms (derived; Open Sessions has no taxonomy of its own). Parents come before children. */
export function listTaxonomy(fetchFn: Fetch = fetch): Promise<TaxonomyTerm[]> {
	return cached('taxonomy.json', fetchFn, parseTaxonomy);
}

/** Provenance for every source in this unit (Open Sessions, ONS borough boundaries). */
export function provenance(fetchFn: Fetch = fetch): Promise<Provenance[]> {
	return cached('provenance.json', fetchFn, parseProvenance);
}

/** The given term ids plus all their descendants. Unknown ids are kept (they match nothing). */
export function expandTerms(
	terms: readonly string[],
	taxonomy: readonly TaxonomyTerm[]
): Set<string> {
	const children = new Map<string, string[]>();
	for (const t of taxonomy) {
		if (!t.parent_id) continue;
		const list = children.get(t.parent_id) ?? [];
		list.push(t.id);
		children.set(t.parent_id, list);
	}
	const out = new Set<string>();
	const stack = [...terms];
	while (stack.length) {
		const id = stack.pop() as string;
		if (out.has(id)) continue;
		out.add(id);
		stack.push(...(children.get(id) ?? []));
	}
	return out;
}

/** Great-circle distance in kilometres. */
export function distanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
	const rad = Math.PI / 180;
	const dLat = (lat2 - lat1) * rad;
	const dLng = (lng2 - lng1) * rad;
	const a =
		Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLng / 2) ** 2;
	return 2 * 6371.0088 * Math.asin(Math.min(1, Math.sqrt(a)));
}

/**
 * Services whose venue is within `radiusKm` of a point, nearest first. With `terms`, only services carrying
 * one of those terms or a child of one (e.g. `activity:team-sports` includes `activity:football`).
 */
export async function getServicesNear(
	lat: number,
	lng: number,
	radiusKm: number,
	terms?: readonly string[] | null,
	fetchFn: Fetch = fetch
): Promise<ServiceNear[]> {
	if (!Number.isFinite(lat) || !Number.isFinite(lng))
		throw new RangeError('getServicesNear: lat and lng must be numbers');
	if (!Number.isFinite(radiusKm) || radiusKm < 0)
		throw new RangeError('getServicesNear: radiusKm must be >= 0');
	const [services, wanted] = await Promise.all([
		listServices(fetchFn),
		terms && terms.length
			? listTaxonomy(fetchFn).then((tax) => expandTerms(terms, tax))
			: Promise.resolve(null)
	]);
	const out: ServiceNear[] = [];
	for (const s of services) {
		if (s.lat === null || s.lng === null) continue;
		if (wanted && !s.taxonomy_terms.some((t) => wanted.has(t))) continue;
		const d = distanceKm(lat, lng, s.lat, s.lng);
		if (d <= radiusKm) out.push({ ...s, distance_km: Math.round(d * 1000) / 1000 });
	}
	return out.sort(
		(a, b) => a.distance_km - b.distance_km || a.service_id.localeCompare(b.service_id)
	);
}

// ------------------------------------------------------------------ organisation matching

const LEGAL_SUFFIX = /\b(ltd|limited|cic|cio|plc|llp|inc|uk)\b\.?$/;

/** Same rules as the staging step: ASCII-fold, lowercase, & → and, drop punctuation, leading "the", legal suffixes. */
export function normaliseOrganisationName(name: string | null | undefined): string {
	if (!name) return '';
	let s = name
		.normalize('NFKD')
		.replace(/[\u0080-\uffff]/g, '')
		.toLowerCase()
		.replace(/&/g, ' and ')
		.replace(/[^a-z0-9 ]+/g, ' ')
		.replace(/\s+/g, ' ')
		.trim()
		.replace(/^the /, '');
	for (let i = 0; i < 2; i++) s = s.replace(LEGAL_SUFFIX, '').trim();
	return s;
}

/** Hosts shared by many organisations, where the first path segment identifies the organisation. */
const PATH_HOSTS = new Set([
	'facebook.com',
	'instagram.com',
	'twitter.com',
	'x.com',
	'linktr.ee',
	'e-voice.org.uk',
	'sites.google.com',
	'youtube.com',
	'linkedin.com',
	'tiktok.com',
	'eventbrite.co.uk',
	'eventbrite.com',
	'groups.io',
	'meetup.com',
	'wixsite.com',
	'square.site',
	'parkrun.org.uk',
	'parkrun.com',
	'zumba.com'
]);

/** Host without www.; on shared hosts (social sites, parkrun) also the first path segment. '' when not a URL. */
export function normaliseWebsite(url: string | null | undefined): string {
	if (!url || !url.trim()) return '';
	let u = url.trim();
	if (!u.includes('://')) u = `http://${u}`;
	let parsed: URL;
	try {
		parsed = new URL(u);
	} catch {
		return '';
	}
	const host = parsed.hostname.toLowerCase().replace(/^(www\d?|m)\./, '');
	if (!host || !host.includes('.')) return '';
	const seg = parsed.pathname.split('/').filter(Boolean);
	const shared = PATH_HOSTS.has(host) || [...PATH_HOSTS].some((h) => host.endsWith(`.${h}`));
	return shared ? host + (seg.length ? `/${seg[0].toLowerCase()}` : '') : host;
}

const STOP = new Set([
	'and',
	'of',
	'the',
	'for',
	'in',
	'at',
	'a',
	'to',
	'london',
	'club',
	'community'
]);
const tokens = (s: string) => new Set(s.split(' ').filter((t) => t.length > 1 && !STOP.has(t)));

function looksLikeWebsite(q: string): boolean {
	const s = q.trim();
	return (
		/^https?:\/\//i.test(s) || /^www\./i.test(s) || (!/\s/.test(s) && /\.[a-z]{2,}(\/|$)/i.test(s))
	);
}

function nameMatch(
	query: string,
	candidate: string
): { method: OrganisationMatchMethod; confidence: number } | null {
	if (!query || !candidate) return null;
	if (query === candidate) return { method: 'name_exact', confidence: 0.9 };
	const [short, long] = query.length <= candidate.length ? [query, candidate] : [candidate, query];
	if (short.split(' ').length >= 2 && short.length >= 6 && ` ${long} `.includes(` ${short} `)) {
		return { method: 'name_contains', confidence: 0.6 };
	}
	const a = tokens(query);
	const b = tokens(candidate);
	if (!a.size || !b.size) return null;
	let shared = 0;
	for (const t of a) if (b.has(t)) shared++;
	const jaccard = shared / (a.size + b.size - shared);
	if (shared >= 2 && jaccard >= 0.6)
		return { method: 'name_tokens', confidence: Math.round(jaccard * 50) / 100 };
	return null;
}

/**
 * Services run by an organisation, matched on normalised website (best) or normalised name. A string that looks
 * like a URL or domain is matched as a website, anything else as a name; pass `{ name, website }` to try both.
 * Organisations whose name is hidden (may be a person's name) cannot be matched. Best matches first.
 */
export async function getServicesByOrganisation(
	query: OrganisationQuery,
	fetchFn: Fetch = fetch
): Promise<OrganisationMatch[]> {
	const q =
		typeof query === 'string'
			? looksLikeWebsite(query)
				? { website: query }
				: { name: query }
			: query;
	const qName = normaliseOrganisationName(q.name);
	const qWeb = normaliseWebsite(q.website);
	if (!qName && !qWeb) return [];

	const services = await listServices(fetchFn);
	const groups = new Map<string, OrganisationMatch>();
	for (const s of services) {
		if (!s.organisation_name && !s.organisation_website) continue;
		const sWeb = normaliseWebsite(s.organisation_website);
		const sName = normaliseOrganisationName(s.organisation_name);
		let m: { method: OrganisationMatchMethod; confidence: number } | null = null;
		if (qWeb && sWeb && qWeb === sWeb) m = { method: 'website', confidence: 0.95 };
		else if (qName) m = nameMatch(qName, sName);
		if (!m) continue;
		const key = `${sName}|${sWeb}`;
		const g = groups.get(key);
		if (g) g.services.push(s);
		else
			groups.set(key, {
				organisation_name: s.organisation_name,
				organisation_website: s.organisation_website,
				...m,
				services: [s]
			});
	}
	return [...groups.values()].sort(
		(a, b) =>
			b.confidence - a.confidence ||
			(a.organisation_name ?? '').localeCompare(b.organisation_name ?? '') ||
			(a.organisation_website ?? '').localeCompare(b.organisation_website ?? '')
	);
}
