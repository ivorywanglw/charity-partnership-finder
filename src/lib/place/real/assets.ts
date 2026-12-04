/**
 * Real London community assets (schools, GP practices, pharmacies, dentists, hospitals and clinics,
 * care homes, libraries, community centres, places of worship, sports sites, parks, food banks and
 * social support, youth provision, public transport stops and a few other public places).
 *
 * Static JSON exported by `scripts/place/export_assets.py` into `static/place/data/assets/`:
 * one shard per borough (`<E09 code>.json`), `summary.json` (borough x type counts and shard
 * bounding boxes) and `provenance.json`. Registers own their types (GIAS, NHS ODS, CQC, Active
 * Places, NaPTAN); Overture Maps and OpenStreetMap fill the other types.
 *
 * Browser- and SSR-safe: nothing is fetched at import time. Every function takes an optional
 * `fetchFn` (pass SvelteKit's `fetch` in a load function) and caches results in memory per URL.
 */
import type { PointItem, Provenance } from '../types.js';

export const ASSET_TYPES = [
	'school',
	'gp_practice',
	'pharmacy',
	'dentist',
	'hospital_clinic',
	'care_home',
	'library',
	'community_centre',
	'place_of_worship',
	'sports_facility',
	'park_open_space',
	'food_bank_social_support',
	'youth_centre',
	'transport_stop',
	'other'
] as const;

export type AssetType = (typeof ASSET_TYPES)[number];

export const ASSET_TYPE_LABELS: Record<AssetType, string> = {
	school: 'School',
	gp_practice: 'GP practice',
	pharmacy: 'Pharmacy',
	dentist: 'Dentist',
	hospital_clinic: 'Hospital or clinic',
	care_home: 'Care home',
	library: 'Library',
	community_centre: 'Community centre',
	place_of_worship: 'Place of worship',
	sports_facility: 'Sports facility',
	park_open_space: 'Park or open space',
	food_bank_social_support: 'Food bank or social support',
	youth_centre: 'Youth provision',
	transport_stop: 'Public transport stop',
	other: 'Other public place'
};

export type AssetSource =
	'gias' | 'nhs_ods' | 'cqc' | 'active_places' | 'naptan' | 'overture' | 'osm' | 'osm+overture';

export const ASSET_SOURCE_LABELS: Record<AssetSource, string> = {
	gias: 'DfE Get Information About Schools',
	nhs_ods: 'NHS Organisation Data Service',
	cqc: 'Care Quality Commission',
	active_places: 'Sport England Active Places',
	naptan: 'DfT NaPTAN',
	overture: 'Overture Maps',
	osm: 'OpenStreetMap',
	'osm+overture': 'OpenStreetMap and Overture Maps'
};

/** Provenance `source_id`s behind each data source code (see `provenance()`). */
export const ASSET_SOURCE_PROVENANCE: Record<AssetSource, string[]> = {
	gias: ['dfe-gias'],
	nhs_ods: ['nhs-ods'],
	cqc: ['cqc-active-locations'],
	active_places: ['sport-england-active-places'],
	naptan: ['dft-naptan'],
	overture: ['overture-places'],
	osm: ['openstreetmap'],
	'osm+overture': ['openstreetmap', 'overture-places']
};

/** True when the asset comes from an official register rather than open map data. */
export function isRegisterSource(source: AssetSource): boolean {
	return source !== 'overture' && source !== 'osm' && source !== 'osm+overture';
}

export type Asset = {
	/** Source-prefixed id, e.g. `gias:100000`, `ods:F84001`, `osm:way/1|ovt:<uuid>` for merged rows. */
	id: string;
	/** The ids of every source record behind this asset (two for OSM and Overture merges). */
	sourceIds: string[];
	/** Null when the source has no publishable name (never an empty string). */
	name: string | null;
	type: AssetType;
	lat: number;
	lng: number;
	source: AssetSource;
	/** Finer category from the source, e.g. "Primary school", "Bus stop", "Care home with nursing". */
	subtype: string | null;
	boroughCode: string;
};

export type AssetNear = Asset & { distanceKm: number };

export type BoroughAssetCounts = {
	code: string;
	name: string;
	/** Assets listed in this export. 0 means none listed for that type, not missing data. */
	counts: Record<AssetType, number>;
	total: number;
};

/** [min_lng, min_lat, max_lng, max_lat] of the points in a shard. */
export type BBox = [number, number, number, number];

export type AssetShard = { boroughCode: string; path: string; count: number; bbox: BBox | null };

export type AssetSummary = {
	asOf: string;
	types: AssetType[];
	boroughs: BoroughAssetCounts[];
	shards: AssetShard[];
	/** Data source code -> provenance source_ids. */
	sources: Record<string, string[]>;
	sourceCountsByType: Partial<Record<AssetType, Partial<Record<AssetSource, number>>>>;
};

type Table = { columns: string[]; rows: unknown[][] };
type RawSummary = {
	as_of: string;
	types: string[];
	columns: string[];
	rows: unknown[][];
	shards: Table;
	sources?: Record<string, string | string[]>;
	source_counts_by_type?: Record<string, Record<string, number>>;
};
type RawShard = Table & { borough_code: string; borough_name?: string };

export const ASSETS_BASE_URL = '/place/data/assets';

const TYPE_SET = new Set<string>(ASSET_TYPES);
const SOURCE_SET = new Set<string>(Object.keys(ASSET_SOURCE_LABELS));
const cache = new Map<string, Promise<unknown>>();

/** Forget cached responses (tests, or after the data is republished). */
export function clearAssetsCache(): void {
	cache.clear();
}

function cached<T>(key: string, load: () => Promise<T>): Promise<T> {
	const hit = cache.get(key) as Promise<T> | undefined;
	if (hit) return hit;
	const p = load();
	cache.set(key, p);
	// A failed request is not cached, so the next call retries.
	p.catch(() => {
		if (cache.get(key) === p) cache.delete(key);
	});
	return p;
}

async function getJson<T>(path: string, fetchFn: typeof fetch): Promise<T> {
	const url = `${ASSETS_BASE_URL}/${path}`;
	const res = await fetchFn(url);
	if (!res.ok) throw new Error(`Place assets: ${url} returned HTTP ${res.status}`);
	return (await res.json()) as T;
}

function str(v: unknown): string | null {
	return typeof v === 'string' && v !== '' ? v : null;
}

function num(v: unknown): number | null {
	return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

function parseSummary(raw: RawSummary): AssetSummary {
	const col = (name: string) => raw.columns.indexOf(name);
	const iCode = col('borough_code');
	const iName = col('borough_name');
	const iTotal = col('total');
	const boroughs = raw.rows.map((r) => {
		const counts = {} as Record<AssetType, number>;
		for (const t of ASSET_TYPES) {
			const i = col(t);
			counts[t] = i >= 0 ? (num(r[i]) ?? 0) : 0;
		}
		const total = iTotal >= 0 ? num(r[iTotal]) : null;
		return {
			code: String(r[iCode]),
			name: String(r[iName]),
			counts,
			total: total ?? ASSET_TYPES.reduce((s, t) => s + counts[t], 0)
		};
	});
	const s = (name: string) => raw.shards.columns.indexOf(name);
	const shards = raw.shards.rows.map((r) => {
		const bbox = r[s('bbox')];
		return {
			boroughCode: String(r[s('borough_code')]),
			path: String(r[s('path')]),
			count: num(r[s('count')]) ?? 0,
			bbox:
				Array.isArray(bbox) && bbox.length === 4 && bbox.every((x) => num(x) !== null)
					? (bbox as BBox)
					: null
		};
	});
	return {
		asOf: raw.as_of,
		types: raw.types.filter((t): t is AssetType => TYPE_SET.has(t)),
		boroughs,
		shards,
		sources: Object.fromEntries(
			Object.entries(raw.sources ?? {}).map(([k, v]) => [k, Array.isArray(v) ? v : [v]])
		),
		sourceCountsByType: (raw.source_counts_by_type ?? {}) as AssetSummary['sourceCountsByType']
	};
}

function parseShard(raw: RawShard): Asset[] {
	const c = (name: string) => raw.columns.indexOf(name);
	const [iId, iName, iType, iLat, iLng, iSource, iSubtype] = [
		c('id'),
		c('name'),
		c('type'),
		c('lat'),
		c('lng'),
		c('source'),
		c('subtype')
	];
	const out: Asset[] = [];
	for (const r of raw.rows) {
		const id = str(r[iId]);
		const type = str(r[iType]);
		const source = str(r[iSource]);
		const lat = num(r[iLat]);
		const lng = num(r[iLng]);
		if (!id || !type || !TYPE_SET.has(type) || !source || !SOURCE_SET.has(source)) continue;
		if (lat === null || lng === null) continue;
		out.push({
			id,
			sourceIds: id.split('|'),
			name: str(r[iName]),
			type: type as AssetType,
			lat,
			lng,
			source: source as AssetSource,
			subtype: iSubtype >= 0 ? str(r[iSubtype]) : null,
			boroughCode: raw.borough_code
		});
	}
	return out;
}

/** Borough x type counts, shard bounding boxes and the source mapping. */
export function getAssetSummary(fetchFn: typeof fetch = fetch): Promise<AssetSummary> {
	return cached('summary', async () =>
		parseSummary(await getJson<RawSummary>('summary.json', fetchFn))
	);
}

/** Asset counts per borough and type (all 33 boroughs, all types; 0 means none listed). */
export async function getBoroughAssetCounts(
	fetchFn: typeof fetch = fetch
): Promise<BoroughAssetCounts[]> {
	return (await getAssetSummary(fetchFn)).boroughs;
}

/** Every asset in one borough (E09 code). Unknown codes resolve to []. */
export async function getBoroughAssets(
	code: string,
	fetchFn: typeof fetch = fetch
): Promise<Asset[]> {
	const summary = await getAssetSummary(fetchFn);
	const shard = summary.shards.find((s) => s.boroughCode === code);
	if (!shard || shard.count === 0) return [];
	return loadShard(shard, fetchFn);
}

function loadShard(shard: AssetShard, fetchFn: typeof fetch): Promise<Asset[]> {
	return cached(`shard:${shard.path}`, async () =>
		parseShard(await getJson<RawShard>(shard.path, fetchFn))
	);
}

const EARTH_RADIUS_KM = 6371.0088;
/** Slack added to the shard bounding-box test so rounding never drops a shard at the edge. */
const BBOX_MARGIN_KM = 0.05;

/** Great-circle distance in km. */
export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
	const toRad = Math.PI / 180;
	const dLat = (lat2 - lat1) * toRad;
	const dLng = (lng2 - lng1) * toRad;
	const a =
		Math.sin(dLat / 2) ** 2 +
		Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.sin(dLng / 2) ** 2;
	return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(a)));
}

/** Distance in km from a point to the nearest point of a lng/lat bounding box (0 when inside). */
export function distanceToBBoxKm(lat: number, lng: number, bbox: BBox): number {
	const [minLng, minLat, maxLng, maxLat] = bbox;
	const cLat = Math.min(Math.max(lat, minLat), maxLat);
	const cLng = Math.min(Math.max(lng, minLng), maxLng);
	return haversineKm(lat, lng, cLat, cLng);
}

/**
 * Assets within `radiusKm` of a point, nearest first. Only the borough shards whose points can be
 * within reach are fetched. `types` limits the asset types (omit or null for all; [] returns []).
 */
export async function getAssetsNear(
	lat: number,
	lng: number,
	radiusKm: number,
	types?: readonly AssetType[] | null,
	fetchFn: typeof fetch = fetch
): Promise<AssetNear[]> {
	if (![lat, lng, radiusKm].every(Number.isFinite) || radiusKm < 0) return [];
	if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return [];
	const wanted = types ? new Set<AssetType>(types) : null;
	if (wanted && wanted.size === 0) return [];

	const summary = await getAssetSummary(fetchFn);
	const countsByBorough = new Map(summary.boroughs.map((b) => [b.code, b.counts]));
	const shards = summary.shards.filter((s) => {
		if (s.count === 0 || !s.bbox) return false;
		if (wanted) {
			const counts = countsByBorough.get(s.boroughCode);
			if (counts && ![...wanted].some((t) => (counts[t] ?? 0) > 0)) return false;
		}
		return distanceToBBoxKm(lat, lng, s.bbox) <= radiusKm + BBOX_MARGIN_KM;
	});

	const loaded = await Promise.all(shards.map((s) => loadShard(s, fetchFn)));
	const out: AssetNear[] = [];
	for (const assets of loaded) {
		for (const a of assets) {
			if (wanted && !wanted.has(a.type)) continue;
			const d = haversineKm(lat, lng, a.lat, a.lng);
			if (d <= radiusKm) out.push({ ...a, distanceKm: d });
		}
	}
	out.sort((a, b) => a.distanceKm - b.distanceKm || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
	return out;
}

/** Provenance for every source in the assets export (registers, Overture, OSM, ONS boundaries). */
export function provenance(fetchFn: typeof fetch = fetch): Promise<Provenance[]> {
	return cached('provenance', () => getJson<Provenance[]>('provenance.json', fetchFn));
}

/** Map an asset to a map point (label falls back to the subtype, then the type label). */
export function assetToPointItem(asset: Asset): PointItem {
	const item: PointItem = {
		id: asset.id,
		lat: asset.lat,
		lng: asset.lng,
		label: asset.name ?? asset.subtype ?? ASSET_TYPE_LABELS[asset.type],
		category: asset.type
	};
	const detail = [asset.subtype, ASSET_SOURCE_LABELS[asset.source]].filter(Boolean).join(' · ');
	if (detail) item.detail = detail;
	return item;
}
