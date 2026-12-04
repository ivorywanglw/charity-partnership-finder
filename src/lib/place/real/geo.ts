/**
 * Real London reference geography (ONS, OGL v3): codes, names and parents of every LSOA 2021,
 * MSOA 2021, ward (May 2026) and borough. Static JSON exported by scripts/place/export_geo.py
 * into static/place/data/geo/.
 *
 * Safe to import during SSR: nothing is fetched until a function is called. Pass SvelteKit's
 * `fetch` from a load function as `fetchFn`; in the browser the global `fetch` is the default.
 * Each file is fetched once and kept in an in-memory promise cache (failed fetches are not cached).
 *
 * LSOA -> MSOA -> borough is the ONS exact fit. LSOA -> ward is the ONS best fit (the ward that
 * holds the LSOA's population-weighted centroid), so LSOA figures summed to wards are approximate.
 */
import type { AreaLevel, Provenance } from '../types.js';

export const GEO_DATA_URL = '/place/data/geo';

export type BoroughArea = { level: 'borough'; code: string; name: string };
export type MsoaArea = { level: 'msoa'; code: string; name: string; boroughCode: string };
export type WardArea = {
	level: 'ward';
	code: string;
	name: string;
	boroughCode: string;
	/** LSOAs that best-fit this ward. Null (not 0) when none do, e.g. 20 small City of London wards. */
	lsoaBestFitCount: number | null;
};
export type LsoaArea = {
	level: 'lsoa';
	code: string;
	name: string;
	msoaCode: string;
	/** Best-fit ward, not an exact fit. */
	wardCode: string;
	boroughCode: string;
};
export type GeoArea = BoroughArea | MsoaArea | WardArea | LsoaArea;

export type GeoLookups = {
	region: { code: string; name: string };
	boroughs: BoroughArea[];
	msoas: MsoaArea[];
	wards: WardArea[];
	lsoas: LsoaArea[];
	/** Caveats shipped with the data (best fit, null ward counts). */
	notes: string[];
	/** Provenance source ids behind each table; match `provenance()` entries. */
	sourceIds: Record<AreaLevel, string[]>;
	/** Any LSOA, MSOA, ward or borough by code (case and surrounding spaces ignored); null when unknown. */
	area(code: string): GeoArea | null;
	/** Name of an LSOA, MSOA, ward, borough or the London region; null when unknown. */
	name(code: string): string | null;
	/** Borough code an area lies in. A borough returns itself; the region and unknown codes return null. */
	parentBorough(code: string): string | null;
	/** LSOAs in an area, sorted by code: exact for a borough or MSOA, best fit for a ward. */
	lsoasIn(code: string): LsoaArea[];
};

/** Area level from the ONS code prefix (E01 LSOA, E02 MSOA, E05 ward, E09 London borough). */
export function levelOfCode(code: string): AreaLevel | null {
	const prefix = normalizeCode(code).slice(0, 3);
	if (prefix === 'E01') return 'lsoa';
	if (prefix === 'E02') return 'msoa';
	if (prefix === 'E05') return 'ward';
	if (prefix === 'E09') return 'borough';
	return null;
}

/** All London lookups and names (one fetch of lookups.json, about 410 KB, cached). */
export function getLookups(fetchFn: typeof fetch = fetch): Promise<GeoLookups> {
	return cached('lookups.json', async () =>
		buildLookups(await fetchJson<LookupsFile>(fetchFn, 'lookups.json'))
	);
}

/** Name of an LSOA, MSOA, ward, borough or the London region; null when the code is unknown. */
export async function areaName(
	code: string,
	fetchFn: typeof fetch = fetch
): Promise<string | null> {
	return (await getLookups(fetchFn)).name(code);
}

/** Borough code an LSOA, MSOA or ward lies in (a borough returns itself); null when unknown. */
export async function parentBorough(
	code: string,
	fetchFn: typeof fetch = fetch
): Promise<string | null> {
	return (await getLookups(fetchFn)).parentBorough(code);
}

/** Sources behind the lookups and the MSOA and ward layers. */
export function provenance(fetchFn: typeof fetch = fetch): Promise<Provenance[]> {
	return cached('provenance.json', async () => {
		const data = await fetchJson<unknown>(fetchFn, 'provenance.json');
		if (!Array.isArray(data)) throw new Error('geo: provenance.json is not an array');
		return data as Provenance[];
	});
}

/** Forget cached files (tests, or after a data refresh). */
export function resetGeoCache(): void {
	cache.clear();
}

// ---------------------------------------------------------------------------------------------

type Table = { columns: string[]; source_ids?: string[]; rows: unknown[][] };
type LookupsFile = {
	schema?: string;
	region?: { code: string; name: string };
	notes?: string[];
	borough: Table;
	msoa: Table;
	ward: Table;
	lsoa: Table;
};

const cache = new Map<string, Promise<unknown>>();

function cached<T>(key: string, load: () => Promise<T>): Promise<T> {
	const hit = cache.get(key) as Promise<T> | undefined;
	if (hit) return hit;
	const promise = load();
	cache.set(key, promise);
	promise.catch(() => {
		if (cache.get(key) === promise) cache.delete(key);
	});
	return promise;
}

async function fetchJson<T>(fetchFn: typeof fetch, file: string): Promise<T> {
	const res = await fetchFn(`${GEO_DATA_URL}/${file}`);
	if (!res.ok) throw new Error(`geo: ${file} returned HTTP ${res.status}`);
	return (await res.json()) as T;
}

function normalizeCode(code: string): string {
	return typeof code === 'string' ? code.trim().toUpperCase() : '';
}

/** Read rows by column name, so the column order in the file can change. */
function reader(table: Table | undefined, tableName: string, required: string[]) {
	if (!table || !Array.isArray(table.columns) || !Array.isArray(table.rows)) {
		throw new Error(`geo: lookups.json has no ${tableName} table`);
	}
	const index = new Map(table.columns.map((c, i) => [c, i]));
	for (const column of required) {
		if (!index.has(column)) throw new Error(`geo: ${tableName} table has no ${column} column`);
	}
	const str = (row: unknown[], column: string): string => {
		const value = row[index.get(column)!];
		if (typeof value !== 'string' || value === '') {
			throw new Error(`geo: ${tableName}.${column} is not a code or name`);
		}
		return value;
	};
	const numOrNull = (row: unknown[], column: string): number | null => {
		const value = row[index.get(column)!];
		return typeof value === 'number' && Number.isFinite(value) ? value : null;
	};
	return { rows: table.rows, str, numOrNull, sourceIds: table.source_ids ?? [] };
}

function buildLookups(file: LookupsFile): GeoLookups {
	const b = reader(file.borough, 'borough', ['code', 'name']);
	const m = reader(file.msoa, 'msoa', ['code', 'name', 'borough_code']);
	const w = reader(file.ward, 'ward', ['code', 'name', 'borough_code', 'n_lsoa_best_fit']);
	const l = reader(file.lsoa, 'lsoa', ['code', 'name', 'msoa_code', 'ward_code', 'borough_code']);

	const byCode = (a: { code: string }, z: { code: string }) =>
		a.code < z.code ? -1 : a.code > z.code ? 1 : 0;
	const boroughs: BoroughArea[] = b.rows
		.map((r) => ({ level: 'borough' as const, code: b.str(r, 'code'), name: b.str(r, 'name') }))
		.sort(byCode);
	const msoas: MsoaArea[] = m.rows
		.map((r) => ({
			level: 'msoa' as const,
			code: m.str(r, 'code'),
			name: m.str(r, 'name'),
			boroughCode: m.str(r, 'borough_code')
		}))
		.sort(byCode);
	const wards: WardArea[] = w.rows
		.map((r) => ({
			level: 'ward' as const,
			code: w.str(r, 'code'),
			name: w.str(r, 'name'),
			boroughCode: w.str(r, 'borough_code'),
			lsoaBestFitCount: w.numOrNull(r, 'n_lsoa_best_fit')
		}))
		.sort(byCode);
	const lsoas: LsoaArea[] = l.rows
		.map((r) => ({
			level: 'lsoa' as const,
			code: l.str(r, 'code'),
			name: l.str(r, 'name'),
			msoaCode: l.str(r, 'msoa_code'),
			wardCode: l.str(r, 'ward_code'),
			boroughCode: l.str(r, 'borough_code')
		}))
		.sort(byCode);

	const areas = new Map<string, GeoArea>();
	for (const a of [...boroughs, ...msoas, ...wards, ...lsoas]) areas.set(a.code, a);

	const children = new Map<string, LsoaArea[]>();
	const addChild = (parent: string, lsoa: LsoaArea) => {
		const list = children.get(parent);
		if (list) list.push(lsoa);
		else children.set(parent, [lsoa]);
	};
	for (const lsoa of lsoas) {
		addChild(lsoa.boroughCode, lsoa);
		addChild(lsoa.msoaCode, lsoa);
		addChild(lsoa.wardCode, lsoa);
	}

	const region = file.region ?? { code: 'E12000007', name: 'London' };

	return {
		region,
		boroughs,
		msoas,
		wards,
		lsoas,
		notes: file.notes ?? [],
		sourceIds: { borough: b.sourceIds, msoa: m.sourceIds, ward: w.sourceIds, lsoa: l.sourceIds },
		area: (code) => areas.get(normalizeCode(code)) ?? null,
		name(code) {
			const c = normalizeCode(code);
			if (c === region.code) return region.name;
			return areas.get(c)?.name ?? null;
		},
		parentBorough(code) {
			const a = areas.get(normalizeCode(code));
			if (!a) return null;
			return a.level === 'borough' ? a.code : a.boroughCode;
		},
		lsoasIn(code) {
			const a = areas.get(normalizeCode(code));
			if (!a) return [];
			if (a.level === 'lsoa') return [a];
			return [...(children.get(a.code) ?? [])];
		}
	};
}
