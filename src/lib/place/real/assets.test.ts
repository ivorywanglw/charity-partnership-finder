import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
	ASSET_TYPES,
	assetToPointItem,
	clearAssetsCache,
	distanceToBBoxKm,
	getAssetSummary,
	getAssetsNear,
	getBoroughAssetCounts,
	getBoroughAssets,
	haversineKm,
	isRegisterSource,
	provenance
} from './assets.js';

// Tiny fixture in the published shape. Borough A is around (51.50, -0.10), B is ~20 km east,
// C has no assets at all.
const COLUMNS = ['id', 'name', 'type', 'lat', 'lng', 'source', 'subtype'];
const zeroCounts = ASSET_TYPES.map(() => 0);
function countsRow(code: string, name: string, counts: Partial<Record<string, number>>) {
	const values = ASSET_TYPES.map((t) => counts[t] ?? 0);
	return [code, name, ...values, values.reduce((a, b) => a + b, 0)];
}

const SUMMARY = {
	unit: 'assets',
	as_of: '2026-12-04',
	types: [...ASSET_TYPES],
	columns: ['borough_code', 'borough_name', ...ASSET_TYPES, 'total'],
	rows: [
		countsRow('E09000001', 'Alpha', { school: 1, park_open_space: 2, library: 1, other: 1 }),
		countsRow('E09000002', 'Beta', { school: 1 }),
		['E09000003', 'Gamma', ...zeroCounts, 0]
	],
	shards: {
		columns: ['borough_code', 'path', 'count', 'bbox'],
		rows: [
			['E09000001', 'E09000001.json', 5, [-0.11, 51.49, -0.09, 51.51]],
			['E09000002', 'E09000002.json', 1, [0.18, 51.49, 0.19, 51.51]],
			['E09000003', 'E09000003.json', 0, null]
		]
	},
	sources: {
		gias: ['dfe-gias'],
		osm: ['openstreetmap'],
		overture: ['overture-places'],
		'osm+overture': ['openstreetmap', 'overture-places']
	},
	source_counts_by_type: { school: { gias: 2 } }
};

const SHARD_A = {
	borough_code: 'E09000001',
	borough_name: 'Alpha',
	columns: COLUMNS,
	rows: [
		['gias:1', 'Alpha Primary School', 'school', 51.5, -0.1, 'gias', 'Primary school'],
		['osm:way/7|ovt:abc', 'Alpha Park', 'park_open_space', 51.505, -0.1, 'osm+overture', 'Park'],
		['osm:node/9', null, 'park_open_space', 51.5, -0.095, 'osm', 'Playground'],
		['osm:node/10', 'Far Library', 'library', 51.51, -0.09, 'osm', 'Library'],
		['ovt:x', 'Mystery', 'not_a_type', 51.5, -0.1, 'overture', null],
		['ovt:y', 'Post Office', 'other', 51.5001, -0.1001, 'overture', null]
	]
};
const SHARD_B = {
	borough_code: 'E09000002',
	borough_name: 'Beta',
	columns: COLUMNS,
	rows: [['gias:2', 'Beta School', 'school', 51.5, 0.185, 'gias', 'Secondary school']]
};
const PROVENANCE = [
	{
		source_id: 'dfe-gias',
		title: 'GIAS',
		publisher: 'DfE',
		source_url: 'https://example.org',
		licence: 'OGL-UK-3.0',
		attribution: 'Contains public sector information',
		retrieved_at: '2026-12-04',
		as_of: '2026-12-04',
		resolution: 'point',
		evidence_type: 'directory_listing'
	}
];

const FILES: Record<string, unknown> = {
	'/place/data/assets/summary.json': SUMMARY,
	'/place/data/assets/E09000001.json': SHARD_A,
	'/place/data/assets/E09000002.json': SHARD_B,
	'/place/data/assets/provenance.json': PROVENANCE
};

function fakeFetch(files: Record<string, unknown> = FILES) {
	const calls: string[] = [];
	const fn = vi.fn(async (input: RequestInfo | URL) => {
		const url = String(input);
		calls.push(url);
		if (!(url in files)) return new Response('not found', { status: 404 });
		return new Response(JSON.stringify(files[url]), {
			status: 200,
			headers: { 'content-type': 'application/json' }
		});
	});
	return { fetchFn: fn as unknown as typeof fetch, calls };
}

beforeEach(() => clearAssetsCache());
afterEach(() => vi.unstubAllGlobals());

describe('module import', () => {
	it('does not fetch at import time', async () => {
		const spy = vi.fn();
		vi.stubGlobal('fetch', spy);
		vi.resetModules();
		await import('./assets.js');
		expect(spy).not.toHaveBeenCalled();
	});
});

describe('getAssetsNear', () => {
	it('loads only the shards within reach and filters by radius, nearest first', async () => {
		const { fetchFn, calls } = fakeFetch();
		const near = await getAssetsNear(51.5, -0.1, 0.6, undefined, fetchFn);

		expect(calls).toContain('/place/data/assets/summary.json');
		expect(calls).toContain('/place/data/assets/E09000001.json');
		expect(calls).not.toContain('/place/data/assets/E09000002.json');
		expect(calls).not.toContain('/place/data/assets/E09000003.json');

		// Far Library is ~1.3 km away; the unknown type row is skipped.
		expect(near.map((a) => a.id)).toEqual(['gias:1', 'ovt:y', 'osm:node/9', 'osm:way/7|ovt:abc']);
		expect(near[0].distanceKm).toBe(0);
		for (let i = 1; i < near.length; i++) {
			expect(near[i].distanceKm).toBeGreaterThanOrEqual(near[i - 1].distanceKm);
			expect(near[i].distanceKm).toBeLessThanOrEqual(0.6);
		}
	});

	it('keeps a missing name as null and a missing subtype as null', async () => {
		const { fetchFn } = fakeFetch();
		const near = await getAssetsNear(51.5, -0.1, 1, undefined, fetchFn);
		const playground = near.find((a) => a.id === 'osm:node/9');
		expect(playground?.name).toBeNull();
		expect(playground?.subtype).toBe('Playground');
		expect(near.find((a) => a.id === 'ovt:y')?.subtype).toBeNull();
	});

	it('splits merged OSM and Overture ids into sourceIds', async () => {
		const { fetchFn } = fakeFetch();
		const near = await getAssetsNear(51.5, -0.1, 1, ['park_open_space'], fetchFn);
		const park = near.find((a) => a.id === 'osm:way/7|ovt:abc');
		expect(park?.sourceIds).toEqual(['osm:way/7', 'ovt:abc']);
		expect(park?.source).toBe('osm+overture');
		expect(park?.boroughCode).toBe('E09000001');
	});

	it('filters by type and skips shards that have none of the requested types', async () => {
		const { fetchFn, calls } = fakeFetch();
		const libraries = await getAssetsNear(51.5, -0.1, 50, ['library'], fetchFn);
		expect(libraries.map((a) => a.id)).toEqual(['osm:node/10']);
		// Borough B has schools only, so its shard is not fetched for a library query.
		expect(calls).not.toContain('/place/data/assets/E09000002.json');

		const schools = await getAssetsNear(51.5, -0.1, 50, ['school'], fetchFn);
		expect(schools.map((a) => a.id)).toEqual(['gias:1', 'gias:2']);
		expect(calls).toContain('/place/data/assets/E09000002.json');
	});

	it('returns [] without fetching for an empty type list or invalid input', async () => {
		const { fetchFn, calls } = fakeFetch();
		expect(await getAssetsNear(51.5, -0.1, 1, [], fetchFn)).toEqual([]);
		expect(await getAssetsNear(Number.NaN, -0.1, 1, null, fetchFn)).toEqual([]);
		expect(await getAssetsNear(51.5, -0.1, -1, null, fetchFn)).toEqual([]);
		expect(await getAssetsNear(95, -0.1, 1, null, fetchFn)).toEqual([]);
		expect(calls).toEqual([]);
	});

	it('includes a shard whose bounding box is just within the radius', async () => {
		const { fetchFn, calls } = fakeFetch();
		// 0.17 is ~0.7 km west of borough B's bbox edge at 0.18.
		const near = await getAssetsNear(51.5, 0.17, 1.2, null, fetchFn);
		expect(calls).toContain('/place/data/assets/E09000002.json');
		expect(near.map((a) => a.id)).toEqual(['gias:2']);
	});

	it('caches each file once across calls', async () => {
		const { fetchFn, calls } = fakeFetch();
		await getAssetsNear(51.5, -0.1, 1, null, fetchFn);
		await getAssetsNear(51.5, -0.1, 2, null, fetchFn);
		await getBoroughAssetCounts(fetchFn);
		expect(calls.filter((u) => u.endsWith('summary.json'))).toHaveLength(1);
		expect(calls.filter((u) => u.endsWith('E09000001.json'))).toHaveLength(1);
	});

	it('rejects on an HTTP error and retries on the next call', async () => {
		const files404: Record<string, unknown> = { ...FILES };
		delete files404['/place/data/assets/E09000001.json'];
		const failing = fakeFetch(files404);
		await expect(getAssetsNear(51.5, -0.1, 1, null, failing.fetchFn)).rejects.toThrow(/HTTP 404/);

		const ok = fakeFetch();
		const near = await getAssetsNear(51.5, -0.1, 1, null, ok.fetchFn);
		expect(near.length).toBeGreaterThan(0);
		expect(ok.calls).toContain('/place/data/assets/E09000001.json');
	});
});

describe('getBoroughAssetCounts', () => {
	it('returns every type for every borough, with zero counts kept as 0', async () => {
		const { fetchFn } = fakeFetch();
		const counts = await getBoroughAssetCounts(fetchFn);
		expect(counts.map((b) => b.code)).toEqual(['E09000001', 'E09000002', 'E09000003']);
		for (const b of counts) {
			expect(Object.keys(b.counts).sort()).toEqual([...ASSET_TYPES].sort());
		}
		expect(counts[0].counts.park_open_space).toBe(2);
		expect(counts[0].total).toBe(5);
		expect(counts[2].total).toBe(0);
		expect(counts[2].counts.school).toBe(0);
	});
});

describe('getAssetSummary', () => {
	it('exposes shards with bbox (null for an empty borough) and the source mapping', async () => {
		const { fetchFn } = fakeFetch();
		const s = await getAssetSummary(fetchFn);
		expect(s.asOf).toBe('2026-12-04');
		expect(s.types).toEqual([...ASSET_TYPES]);
		expect(s.shards.find((x) => x.boroughCode === 'E09000003')).toEqual({
			boroughCode: 'E09000003',
			path: 'E09000003.json',
			count: 0,
			bbox: null
		});
		expect(s.sources['osm+overture']).toEqual(['openstreetmap', 'overture-places']);
		expect(s.sourceCountsByType.school?.gias).toBe(2);
	});
});

describe('getBoroughAssets', () => {
	it('loads one shard and returns [] for empty or unknown boroughs', async () => {
		const { fetchFn, calls } = fakeFetch();
		expect((await getBoroughAssets('E09000002', fetchFn)).map((a) => a.id)).toEqual(['gias:2']);
		expect(await getBoroughAssets('E09000003', fetchFn)).toEqual([]);
		expect(await getBoroughAssets('E09999999', fetchFn)).toEqual([]);
		expect(calls).not.toContain('/place/data/assets/E09000003.json');
	});
});

describe('provenance', () => {
	it('returns the provenance array', async () => {
		const { fetchFn } = fakeFetch();
		const p = await provenance(fetchFn);
		expect(p).toHaveLength(1);
		expect(p[0].source_id).toBe('dfe-gias');
		expect(p[0].evidence_type).toBe('directory_listing');
	});
});

describe('helpers', () => {
	it('computes distances', () => {
		expect(haversineKm(51.5, -0.1, 51.5, -0.1)).toBe(0);
		// One degree of latitude is about 111.2 km.
		expect(haversineKm(51, 0, 52, 0)).toBeCloseTo(111.2, 0);
		expect(distanceToBBoxKm(51.5, -0.1, [-0.11, 51.49, -0.09, 51.51])).toBe(0);
		expect(distanceToBBoxKm(51.5, -0.12, [-0.11, 51.49, -0.09, 51.51])).toBeCloseTo(0.69, 1);
	});

	it('maps an asset to a point item with label fallbacks', () => {
		const base = {
			id: 'osm:node/9',
			sourceIds: ['osm:node/9'],
			lat: 51.5,
			lng: -0.1,
			type: 'park_open_space' as const,
			source: 'osm' as const,
			boroughCode: 'E09000001'
		};
		expect(assetToPointItem({ ...base, name: null, subtype: 'Playground' }).label).toBe(
			'Playground'
		);
		const noSubtype = assetToPointItem({ ...base, name: null, subtype: null });
		expect(noSubtype.label).toBe('Park or open space');
		expect(noSubtype.category).toBe('park_open_space');
		expect(noSubtype.detail).toBe('OpenStreetMap');
		expect(assetToPointItem({ ...base, name: 'Alpha Park', subtype: 'Park' }).detail).toBe(
			'Park · OpenStreetMap'
		);
	});

	it('tells registers from open map data', () => {
		expect(isRegisterSource('gias')).toBe(true);
		expect(isRegisterSource('naptan')).toBe(true);
		expect(isRegisterSource('osm+overture')).toBe(false);
	});
});
