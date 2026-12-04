import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
	CHARITIES_DATA_BASE,
	clearCharitiesCache,
	getBoroughProvision,
	getCharitiesInBorough,
	getCharitiesIndex,
	getCharitiesNear,
	getCharityProfile,
	haversineKm,
	listUkcatCategories,
	provenance
} from './charities.js';

const COLUMNS = ['number', 'name', 'income', 'lat', 'lng', 'national_flag'];

/** Tiny in-memory copy of the published file layout. */
const FILES: Record<string, unknown> = {
	'index.json': {
		as_of: '2026-12-04',
		columns: COLUMNS,
		boroughs: {
			columns: ['code', 'name', 'charities', 'geocoded', 'bbox'],
			rows: [
				['E09000001', 'City of London', 4, 3, [51.51028, -0.09653, 51.52, -0.08]],
				['E09000002', 'Barking and Dagenham', 1, 1, [51.55, 0.13, 51.55, 0.13]],
				['E09000003', 'Barnet', 1, 0, null]
			]
		},
		profile_shards: 100,
		totals: {
			london_charities: 7,
			registered_in_london_borough: 6,
			not_registered_in_london_borough: 1
		}
	},
	'by-borough/E09000001.json': {
		borough: 'E09000001',
		columns: COLUMNS,
		rows: [
			[200689, 'Alpha Fund', 3531, 51.51613, -0.09653, false],
			[205685, 'Beta Foundation', 0, 51.51028, -0.09301, true],
			[206007, 'Gamma Trust', null, 51.52, -0.08, null],
			[300000, 'Delta Ungeocoded', 100, null, null, false]
		]
	},
	'by-borough/E09000002.json': {
		borough: 'E09000002',
		columns: COLUMNS,
		rows: [[400001, 'Epsilon East', 10, 51.55, 0.13, false]]
	},
	'by-borough/E09000003.json': {
		borough: 'E09000003',
		columns: COLUMNS,
		rows: [[500001, 'Zeta', null, null, null, null]]
	},
	'profiles/09.json': {
		'1000009': {
			name: 'Eta Community Trust',
			income: 0,
			registered_borough: 'E09000025',
			lat: 51.5337,
			lng: 0.02505,
			areas: ['E09000025', 'E09000030'],
			throughout_london: false,
			national: false,
			ukcat: [
				['CV', 'Charity and VCS support'],
				['CV102', 'Fundraising']
			],
			shared_trustees: [
				[1113041, 2, 'trustee_id'],
				[281307, 1, 'trustee_id'],
				[1113041, 1, 'name_match']
			]
		},
		'209': {
			name: 'Theta Outside London',
			income: null,
			registered_borough: null,
			lat: null,
			lng: null,
			areas: ['E09000001'],
			throughout_london: null,
			national: null,
			ukcat: [],
			shared_trustees: []
		}
	},
	'profiles/00.json': {},
	'provision.json': {
		as_of: '2026-12-04',
		columns: ['borough', 'category', 'local', 'all'],
		rows: [
			['E09000001', 'ED', 0, 900],
			['E09000001', 'HE', 12, 1500],
			['E09000002', 'ED', 30, 930],
			['E09000002', 'HE', 7, 1495]
		],
		totals: {
			columns: ['borough', 'local_total', 'all_total', 'local_untagged', 'all_untagged'],
			rows: [
				['E09000001', 40, 2000, 1, 50],
				['E09000002', 60, 2020, 0, 49]
			]
		},
		categories: {
			columns: ['code', 'name', 'charities'],
			rows: [
				['ED', 'Education', 15895],
				['HE', 'Health', 5970]
			]
		}
	},
	'provenance.json': [
		{
			source_id: 'ccew-registered-address-postcodes-io-2026-12-04',
			title: 'Charity registered address: postcode centroid and borough',
			publisher: 'Charity Commission for England and Wales; postcodes.io',
			source_url: 'https://api.postcodes.io/postcodes',
			licence: 'OGL-UK-3.0',
			attribution:
				'Contains public sector information licensed under the Open Government Licence v3.0',
			retrieved_at: '2026-12-04',
			as_of: '2026-12-04',
			resolution: 'postcode centroid',
			evidence_type: 'registered_address'
		}
	]
};

function fakeFetch(files: Record<string, unknown> = FILES) {
	const calls: string[] = [];
	const fn = vi.fn(async (input: RequestInfo | URL) => {
		const url = String(input);
		calls.push(url);
		const prefix = `${CHARITIES_DATA_BASE}/`;
		const path = url.startsWith(prefix) ? url.slice(prefix.length) : url;
		if (!(path in files)) return new Response('not found', { status: 404 });
		return new Response(JSON.stringify(files[path]), {
			status: 200,
			headers: { 'content-type': 'application/json' }
		});
	});
	const paths = () => calls.map((u) => u.slice(CHARITIES_DATA_BASE.length + 1));
	return { fetch: fn as unknown as typeof fetch, calls, paths };
}

beforeEach(() => clearCharitiesCache());
afterEach(() => vi.unstubAllGlobals());

describe('import', () => {
	it('does not fetch at import time', async () => {
		const spy = vi.fn();
		vi.stubGlobal('fetch', spy);
		vi.resetModules();
		await import('./charities.js');
		expect(spy).not.toHaveBeenCalled();
	});
});

describe('getCharitiesInBorough', () => {
	it('decodes the columns header into typed rows and keeps null apart from zero', async () => {
		const f = fakeFetch();
		const rows = await getCharitiesInBorough('E09000001', f.fetch);
		expect(f.paths()).toEqual(['by-borough/E09000001.json']);
		expect(rows).toHaveLength(4);
		expect(rows[0]).toEqual({
			number: '200689',
			name: 'Alpha Fund',
			income: 3531,
			lat: 51.51613,
			lng: -0.09653,
			location_kind: 'registered_address',
			national_flag: false,
			registered_borough: 'E09000001'
		});
		expect(rows[1].income).toBe(0);
		expect(rows[2].income).toBeNull();
		expect(rows[2].national_flag).toBeNull();
		expect(rows[3].lat).toBeNull();
		expect(rows[3].lng).toBeNull();
	});

	it('accepts lower case codes and returns [] for non-London codes without fetching', async () => {
		const f = fakeFetch();
		expect(await getCharitiesInBorough('e09000002', f.fetch)).toHaveLength(1);
		expect(await getCharitiesInBorough('E09000099', f.fetch)).toEqual([]);
		expect(await getCharitiesInBorough('W06000001', f.fetch)).toEqual([]);
		expect(f.paths()).toEqual(['by-borough/E09000002.json']);
	});

	it('caches each shard and returns fresh arrays', async () => {
		const f = fakeFetch();
		const a = await getCharitiesInBorough('E09000001', f.fetch);
		const b = await getCharitiesInBorough('E09000001', f.fetch);
		expect(f.calls).toHaveLength(1);
		expect(a).not.toBe(b);
		a[0].name = 'mutated';
		expect((await getCharitiesInBorough('E09000001', f.fetch))[0].name).toBe('Alpha Fund');
	});

	it('does not cache a failed request', async () => {
		let fail = true;
		const ok = fakeFetch();
		const flaky = (async (input: RequestInfo | URL) =>
			fail ? new Response('boom', { status: 500 }) : ok.fetch(input)) as typeof fetch;
		await expect(getCharitiesInBorough('E09000002', flaky)).rejects.toThrow(/HTTP 500/);
		fail = false;
		expect(await getCharitiesInBorough('E09000002', flaky)).toHaveLength(1);
	});
});

describe('getCharitiesNear', () => {
	const lat = 51.5155;
	const lng = -0.095;

	it('filters by radius, sorts nearest first and skips ungeocoded rows', async () => {
		const f = fakeFetch();
		const near = await getCharitiesNear(lat, lng, 1, f.fetch);
		expect(near.map((c) => c.number)).toEqual(['200689', '205685']);
		expect(near[0].distance_km).toBeLessThan(near[1].distance_km);
		expect(near.every((c) => c.distance_km <= 1)).toBe(true);
		expect(near[0].location_kind).toBe('registered_address');

		const wider = await getCharitiesNear(lat, lng, 5, f.fetch);
		expect(wider.map((c) => c.number)).toEqual(['200689', '205685', '206007']);
		expect(wider.some((c) => c.number === '300000')).toBe(false);
	});

	it('fetches only the shards whose bounding box is within the radius', async () => {
		const f = fakeFetch();
		await getCharitiesNear(lat, lng, 2, f.fetch);
		expect(f.paths().sort()).toEqual(['by-borough/E09000001.json', 'index.json']);

		clearCharitiesCache();
		const g = fakeFetch();
		const all = await getCharitiesNear(lat, lng, 30, g.fetch);
		// Barnet has no geocoded rows (bbox null), so it is never fetched.
		expect(g.paths().sort()).toEqual([
			'by-borough/E09000001.json',
			'by-borough/E09000002.json',
			'index.json'
		]);
		expect(all.at(-1)?.number).toBe('400001');
	});

	it('returns [] when nothing is in range, and exact points for radius 0', async () => {
		const f = fakeFetch();
		expect(await getCharitiesNear(51.0, -1.5, 1, f.fetch)).toEqual([]);
		const exact = await getCharitiesNear(51.51613, -0.09653, 0, f.fetch);
		expect(exact.map((c) => c.number)).toEqual(['200689']);
		expect(exact[0].distance_km).toBe(0);
	});

	it('rejects invalid input', async () => {
		const f = fakeFetch();
		await expect(getCharitiesNear(Number.NaN, 0, 1, f.fetch)).rejects.toThrow(RangeError);
		await expect(getCharitiesNear(51.5, 200, 1, f.fetch)).rejects.toThrow(RangeError);
		await expect(getCharitiesNear(51.5, -0.1, -1, f.fetch)).rejects.toThrow(RangeError);
		expect(f.calls).toHaveLength(0);
	});

	it('haversineKm matches a known distance', () => {
		// About 0.1 degree of latitude is 11.1 km.
		expect(haversineKm(51.5, -0.1, 51.6, -0.1)).toBeCloseTo(11.12, 1);
	});
});

describe('getCharitiesIndex', () => {
	it('decodes borough rows including a null bbox', async () => {
		const f = fakeFetch();
		const idx = await getCharitiesIndex(f.fetch);
		expect(idx.boroughs).toHaveLength(3);
		expect(idx.boroughs[2]).toEqual({
			code: 'E09000003',
			name: 'Barnet',
			charities: 1,
			geocoded: 0,
			bbox: null
		});
		expect(idx.totals.london_charities).toBe(7);
	});
});

describe('getCharityProfile', () => {
	it('reads the shard named by the last two digits and maps tuples to objects', async () => {
		const f = fakeFetch();
		const p = await getCharityProfile('1000009', f.fetch);
		expect(f.paths()).toEqual(['profiles/09.json']);
		expect(p).not.toBeNull();
		expect(p!.number).toBe('1000009');
		expect(p!.income).toBe(0);
		expect(p!.areas).toEqual(['E09000025', 'E09000030']);
		expect(p!.ukcat).toEqual([
			{ code: 'CV', tag: 'Charity and VCS support' },
			{ code: 'CV102', tag: 'Fundraising' }
		]);
		expect(p!.shared_trustees).toEqual([
			{ other_number: '1113041', count: 2, method: 'trustee_id' },
			{ other_number: '281307', count: 1, method: 'trustee_id' },
			{ other_number: '1113041', count: 1, method: 'name_match' }
		]);
		expect(p!.location_kind).toBe('registered_address');
	});

	it('keeps unknown flags and missing location as null, and empty lists as []', async () => {
		const f = fakeFetch();
		const p = await getCharityProfile(209, f.fetch);
		expect(p).toMatchObject({
			number: '209',
			income: null,
			registered_borough: null,
			lat: null,
			lng: null,
			throughout_london: null,
			national: null,
			ukcat: [],
			shared_trustees: []
		});
	});

	it('returns null for invalid or unknown numbers', async () => {
		const f = fakeFetch();
		expect(await getCharityProfile('12a', f.fetch)).toBeNull();
		expect(await getCharityProfile('', f.fetch)).toBeNull();
		expect(await getCharityProfile(-5, f.fetch)).toBeNull();
		expect(f.calls).toHaveLength(0);
		expect(await getCharityProfile(' 100 ', f.fetch)).toBeNull();
		expect(await getCharityProfile('constructor', f.fetch)).toBeNull();
		expect(f.paths()).toEqual(['profiles/00.json']);
	});
});

describe('getBoroughProvision and listUkcatCategories', () => {
	it('lists categories', async () => {
		const f = fakeFetch();
		expect(await listUkcatCategories(f.fetch)).toEqual([
			{ code: 'ED', name: 'Education', charities: 15895 },
			{ code: 'HE', name: 'Health', charities: 5970 }
		]);
	});

	it('returns per-borough counts with denominators for a category', async () => {
		const f = fakeFetch();
		const rows = await getBoroughProvision('he', f.fetch);
		expect(rows).toEqual([
			{
				borough: 'E09000001',
				borough_name: 'City of London',
				category: 'HE',
				category_name: 'Health',
				local: 12,
				all: 1500,
				local_total: 40,
				all_total: 2000
			},
			{
				borough: 'E09000002',
				borough_name: 'Barking and Dagenham',
				category: 'HE',
				category_name: 'Health',
				local: 7,
				all: 1495,
				local_total: 60,
				all_total: 2020
			}
		]);
		// A real zero stays 0.
		const ed = await getBoroughProvision('ED', f.fetch);
		expect(ed[0].local).toBe(0);
		expect(f.calls).toHaveLength(1);
	});

	it('returns all-charity totals without a category and [] for an unknown one', async () => {
		const f = fakeFetch();
		const all = await getBoroughProvision(undefined, f.fetch);
		expect(all.map((r) => [r.borough, r.category, r.local, r.local_total, r.all])).toEqual([
			['E09000001', null, 40, 40, 2000],
			['E09000002', null, 60, 60, 2020]
		]);
		expect(await getBoroughProvision('ZZ', f.fetch)).toEqual([]);
	});
});

describe('provenance', () => {
	it('returns the published provenance entries', async () => {
		const f = fakeFetch();
		const p = await provenance(f.fetch);
		expect(p).toHaveLength(1);
		expect(p[0].evidence_type).toBe('registered_address');
		expect(f.paths()).toEqual(['provenance.json']);
	});
});
