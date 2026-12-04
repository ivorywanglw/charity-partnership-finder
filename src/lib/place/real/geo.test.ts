import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
	GEO_DATA_URL,
	areaName,
	getLookups,
	levelOfCode,
	parentBorough,
	provenance,
	resetGeoCache
} from './geo.js';
import type { LayerManifestEntry } from '../manifest.js';
import type { Provenance } from '../types.js';

/** A tiny slice of the real lookups.json shape: 2 boroughs, 2 MSOAs, 3 wards, 3 LSOAs. */
const LOOKUPS = {
	schema: 'place-geo-lookups/1',
	region: { code: 'E12000007', name: 'London' },
	notes: ['lsoa.ward_code is the ONS best fit'],
	borough: {
		columns: ['code', 'name'],
		source_ids: ['ons-lad-2021-bgc'],
		rows: [
			['E09000007', 'Camden'],
			['E09000001', 'City of London']
		]
	},
	msoa: {
		columns: ['code', 'name', 'borough_code'],
		source_ids: ['ons-oa21-lsoa21-msoa21-lad-2021-lu-v3'],
		rows: [
			['E02000001', 'City of London 001', 'E09000001'],
			['E02000166', 'Camden 001', 'E09000007']
		]
	},
	ward: {
		columns: ['code', 'name', 'borough_code', 'n_lsoa_best_fit'],
		source_ids: ['ons-wd-2026-bgc', 'ons-lsoa21-wd26-lad26-lu'],
		rows: [
			['E05009288', 'Aldersgate', 'E09000001', 1],
			['E05009289', 'Aldgate', 'E09000001', null],
			['E05013652', 'Hampstead Town', 'E09000007', 2]
		]
	},
	lsoa: {
		columns: ['code', 'name', 'msoa_code', 'ward_code', 'borough_code'],
		source_ids: ['ons-oa21-lsoa21-msoa21-lad-2021-lu-v3', 'ons-lsoa21-wd26-lad26-lu'],
		rows: [
			['E01000843', 'Camden 001B', 'E02000166', 'E05013652', 'E09000007'],
			['E01000001', 'City of London 001A', 'E02000001', 'E05009288', 'E09000001'],
			['E01000842', 'Camden 001A', 'E02000166', 'E05013652', 'E09000007']
		]
	}
};

const PROVENANCE: Provenance[] = [
	{
		source_id: 'ons-lad-2021-bgc',
		title: 'Local Authority Districts (December 2021) Boundaries UK BGC',
		publisher: 'Office for National Statistics (Open Geography Portal)',
		source_url: 'https://example.test/lad',
		licence: 'OGL-UK-3.0',
		attribution:
			'Source: Office for National Statistics licensed under the Open Government Licence v.3.0.',
		retrieved_at: '2026-12-04',
		as_of: '2025-08-11',
		resolution: 'borough',
		evidence_type: 'reference_geography'
	}
];

function fakeFetch(files: Record<string, unknown>) {
	const calls: string[] = [];
	const fn = (async (input: RequestInfo | URL) => {
		const url = String(input);
		calls.push(url);
		if (!(url in files)) return new Response('not found', { status: 404 });
		return new Response(JSON.stringify(files[url]), {
			status: 200,
			headers: { 'content-type': 'application/json' }
		});
	}) as typeof fetch;
	return { fn, calls };
}

const FILES = {
	[`${GEO_DATA_URL}/lookups.json`]: LOOKUPS,
	[`${GEO_DATA_URL}/provenance.json`]: PROVENANCE
};

beforeEach(() => resetGeoCache());
afterEach(() => vi.unstubAllGlobals());

describe('getLookups', () => {
	it('fetches /place/data/geo/lookups.json and returns typed, code-sorted areas', async () => {
		const { fn, calls } = fakeFetch(FILES);
		const geo = await getLookups(fn);
		expect(calls).toEqual(['/place/data/geo/lookups.json']);
		expect(geo.region).toEqual({ code: 'E12000007', name: 'London' });
		expect(geo.boroughs.map((b) => b.code)).toEqual(['E09000001', 'E09000007']);
		expect(geo.lsoas.map((l) => l.code)).toEqual(['E01000001', 'E01000842', 'E01000843']);
		expect(geo.msoas[1]).toEqual({
			level: 'msoa',
			code: 'E02000166',
			name: 'Camden 001',
			boroughCode: 'E09000007'
		});
		expect(geo.lsoas[0]).toEqual({
			level: 'lsoa',
			code: 'E01000001',
			name: 'City of London 001A',
			msoaCode: 'E02000001',
			wardCode: 'E05009288',
			boroughCode: 'E09000001'
		});
		expect(geo.sourceIds.ward).toEqual(['ons-wd-2026-bgc', 'ons-lsoa21-wd26-lad26-lu']);
		expect(geo.notes).toHaveLength(1);
	});

	it('keeps a missing ward LSOA count as null, never 0', async () => {
		const geo = await getLookups(fakeFetch(FILES).fn);
		const aldgate = geo.area('E05009289');
		const aldersgate = geo.area('E05009288');
		expect(aldgate?.level === 'ward' && aldgate.lsoaBestFitCount).toBeNull();
		expect(aldersgate?.level === 'ward' && aldersgate.lsoaBestFitCount).toBe(1);
	});

	it('keeps a real zero as 0', async () => {
		const withZero = structuredClone(LOOKUPS);
		withZero.ward.rows[1][3] = 0;
		const geo = await getLookups(fakeFetch({ [`${GEO_DATA_URL}/lookups.json`]: withZero }).fn);
		const ward = geo.area('E05009289');
		expect(ward?.level === 'ward' && ward.lsoaBestFitCount).toBe(0);
	});

	it('reads columns by name, so their order in the file can change', async () => {
		const reordered = structuredClone(LOOKUPS) as typeof LOOKUPS;
		reordered.lsoa.columns = ['borough_code', 'ward_code', 'msoa_code', 'name', 'code'];
		reordered.lsoa.rows = LOOKUPS.lsoa.rows.map((r) => [...r].reverse());
		const geo = await getLookups(fakeFetch({ [`${GEO_DATA_URL}/lookups.json`]: reordered }).fn);
		expect(geo.area('E01000842')).toMatchObject({ name: 'Camden 001A', wardCode: 'E05013652' });
	});

	it('rejects a file without a required column', async () => {
		const broken = structuredClone(LOOKUPS) as { lsoa: { columns: string[] } };
		broken.lsoa.columns = ['code', 'name', 'msoa_code', 'borough_code'];
		await expect(
			getLookups(fakeFetch({ [`${GEO_DATA_URL}/lookups.json`]: broken }).fn)
		).rejects.toThrow(/ward_code/);
	});

	it('fetches once and shares the promise between concurrent and later calls', async () => {
		const { fn, calls } = fakeFetch(FILES);
		const [a, b] = await Promise.all([getLookups(fn), getLookups(fn)]);
		await areaName('E09000001', fn);
		await parentBorough('E01000001', fn);
		expect(a).toBe(b);
		expect(calls).toHaveLength(1);
	});

	it('does not cache a failed fetch, so the next call retries', async () => {
		const missing = fakeFetch({});
		await expect(getLookups(missing.fn)).rejects.toThrow(/HTTP 404/);
		const ok = fakeFetch(FILES);
		const geo = await getLookups(ok.fn);
		expect(geo.boroughs).toHaveLength(2);
		expect(ok.calls).toHaveLength(1);
	});

	it('uses the global fetch by default, at call time', async () => {
		const { fn, calls } = fakeFetch(FILES);
		vi.stubGlobal('fetch', fn);
		expect(await areaName('E09000007')).toBe('Camden');
		expect(calls).toEqual(['/place/data/geo/lookups.json']);
	});
});

describe('lookups by code', () => {
	it('names every level, the region, and ignores case and spaces', async () => {
		const geo = await getLookups(fakeFetch(FILES).fn);
		expect(geo.name('E01000843')).toBe('Camden 001B');
		expect(geo.name('E02000001')).toBe('City of London 001');
		expect(geo.name('E05013652')).toBe('Hampstead Town');
		expect(geo.name('E09000001')).toBe('City of London');
		expect(geo.name('E12000007')).toBe('London');
		expect(geo.name(' e09000007 ')).toBe('Camden');
		expect(geo.name('E09000099')).toBeNull();
		expect(geo.name('')).toBeNull();
		expect(geo.area('E12000007')).toBeNull();
	});

	it('finds the parent borough of LSOAs, MSOAs and wards', async () => {
		const { fn } = fakeFetch(FILES);
		expect(await parentBorough('E01000842', fn)).toBe('E09000007');
		expect(await parentBorough('E02000001', fn)).toBe('E09000001');
		expect(await parentBorough('E05009289', fn)).toBe('E09000001');
		expect(await parentBorough('E09000007', fn)).toBe('E09000007');
		expect(await parentBorough('E12000007', fn)).toBeNull();
		expect(await parentBorough('nope', fn)).toBeNull();
	});

	it('areaName resolves through the cached lookups', async () => {
		const { fn } = fakeFetch(FILES);
		expect(await areaName('E02000166', fn)).toBe('Camden 001');
		expect(await areaName('E01999999', fn)).toBeNull();
	});

	it('lists LSOAs in a borough, an MSOA and a ward (best fit)', async () => {
		const geo = await getLookups(fakeFetch(FILES).fn);
		const codes = (c: string) => geo.lsoasIn(c).map((l) => l.code);
		expect(codes('E09000007')).toEqual(['E01000842', 'E01000843']);
		expect(codes('E02000166')).toEqual(['E01000842', 'E01000843']);
		expect(codes('E05013652')).toEqual(['E01000842', 'E01000843']);
		expect(codes('E05009289')).toEqual([]);
		expect(codes('E01000001')).toEqual(['E01000001']);
		expect(codes('E12000007')).toEqual([]);
		geo.lsoasIn('E09000007').pop();
		expect(codes('E09000007')).toHaveLength(2);
	});
});

describe('levelOfCode', () => {
	it('reads the level from the ONS code prefix', () => {
		expect(levelOfCode('E01000001')).toBe('lsoa');
		expect(levelOfCode('E02000001')).toBe('msoa');
		expect(levelOfCode('e05009288')).toBe('ward');
		expect(levelOfCode('E09000001')).toBe('borough');
		expect(levelOfCode('E12000007')).toBeNull();
		expect(levelOfCode('')).toBeNull();
	});
});

describe('provenance', () => {
	it('fetches provenance.json once', async () => {
		const { fn, calls } = fakeFetch(FILES);
		const first = await provenance(fn);
		const second = await provenance(fn);
		expect(first).toBe(second);
		expect(first[0].evidence_type).toBe('reference_geography');
		expect(calls).toEqual(['/place/data/geo/provenance.json']);
	});

	it('rejects a provenance file that is not an array', async () => {
		const { fn } = fakeFetch({ [`${GEO_DATA_URL}/provenance.json`]: { nope: true } });
		await expect(provenance(fn)).rejects.toThrow(/not an array/);
	});
});

describe('import', () => {
	it('fetches nothing at import time (safe during SSR)', async () => {
		vi.resetModules();
		const spy = vi.fn();
		vi.stubGlobal('fetch', spy);
		await import('./geo.js');
		expect(spy).not.toHaveBeenCalled();
	});
});

describe('published files (small manifests only)', () => {
	const manifests = import.meta.glob<LayerManifestEntry>('../published/layers/*.json', {
		eager: true,
		import: 'default'
	});
	const byId = Object.fromEntries(Object.values(manifests).map((m) => [m.id, m]));
	const shipped = import.meta.glob<Provenance[]>(
		'../../../../static/place/data/geo/provenance.json',
		{
			eager: true,
			import: 'default'
		}
	);
	const shippedProvenance = Object.values(shipped)[0] ?? [];

	it('MSOA and ward manifests follow the borough manifest format', () => {
		const reference = byId['london-boroughs-2021'];
		for (const id of ['london-msoa-2021', 'london-wards-2026']) {
			const entry = byId[id];
			expect(entry, id).toBeDefined();
			expect(Object.keys(entry)).toEqual(Object.keys(reference));
			expect(Object.keys(entry.provenance)).toEqual(Object.keys(reference.provenance));
			expect(entry.url).toBe(`/place/layers/${id}.geojson`);
			expect(entry.bytes).toBeLessThan(3_000_000);
			expect(entry.feature_id_property).toBe('code');
			expect(entry.provenance.evidence_type).toBe('reference_geography');
		}
		expect(byId['london-msoa-2021'].feature_count).toBe(1002);
		expect(byId['london-wards-2026'].feature_count).toBe(704);
		expect(byId['london-wards-2026'].constants?.geography_type).toBe('ward');
	});

	it('unit provenance covers both new layers with full Provenance fields', () => {
		const ids = shippedProvenance.map((p) => p.source_id);
		expect(ids).toContain(byId['london-msoa-2021'].provenance.source_id);
		expect(ids).toContain(byId['london-wards-2026'].provenance.source_id);
		for (const p of shippedProvenance) {
			for (const key of [
				'source_id',
				'title',
				'publisher',
				'source_url',
				'licence',
				'licence_url',
				'attribution',
				'retrieved_at',
				'as_of',
				'period',
				'resolution',
				'method',
				'evidence_type'
			] as const) {
				expect(p[key], `${p.source_id}.${key}`).toBeTruthy();
			}
		}
	});
});
