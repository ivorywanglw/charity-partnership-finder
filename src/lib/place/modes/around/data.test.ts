import { beforeEach, describe, expect, it } from 'vitest';
import { ASSET_TYPES as REAL_ASSET_TYPES, clearAssetsCache } from '#lib/place/real/assets.js';
import { clearCharitiesCache } from '#lib/place/real/charities.js';
import { clearServicesCache } from '#lib/place/real/services.js';
import type { CharityRef } from '#lib/place/types.js';
import {
	charityNumber,
	fetchCharitiesNear,
	fetchCommunityAssetsNear,
	fetchServicesNear,
	registerHref,
	serviceTypeOf
} from './data.js';
import { ASSET_TYPES, OTHER_ACTIVITY, SERVICE_TYPES } from './logic.js';

// Tiny in-memory copies of the published files. Centre (51.5, -0.1); 0.001° of latitude ≈ 0.11 km.
const centre = { lat: 51.5, lng: -0.1 };

const prov = (source_id: string, evidence_type = 'directory_listing') => ({
	source_id,
	title: source_id,
	publisher: `Publisher of ${source_id}`,
	source_url: 'https://example.org',
	licence: 'OGL-UK-3.0',
	attribution: 'Test',
	retrieved_at: '2026-12-04',
	as_of: '2026-12-04',
	resolution: 'point',
	evidence_type
});

const CHARITY_COLUMNS = ['number', 'name', 'income', 'lat', 'lng', 'national_flag'];
const CHARITIES: Record<string, unknown> = {
	'index.json': {
		as_of: '2026-12-04',
		columns: CHARITY_COLUMNS,
		boroughs: {
			columns: ['code', 'name', 'charities', 'geocoded', 'bbox'],
			rows: [
				['E09000001', 'City of London', 7, 6, [51.49, -0.11, 51.52, -0.09]],
				['E09000002', 'Barking and Dagenham', 1, 1, [51.55, 0.13, 51.56, 0.14]]
			]
		},
		profile_shards: 100,
		totals: {
			london_charities: 8,
			registered_in_london_borough: 8,
			not_registered_in_london_borough: 0
		}
	},
	'by-borough/E09000001.json': {
		borough: 'E09000001',
		columns: CHARITY_COLUMNS,
		rows: [
			[1000001, 'FOCUS TRUST', 5000, 51.501, -0.1, false],
			[1000002, 'LOCAL HELP', null, 51.505, -0.1, false],
			[1000003, 'NATIONAL HQ', 0, 51.502, -0.1, true],
			[1000004, 'PEER WITHOUT COORDINATES', 100, 51.503, -0.1, false],
			[1000005, 'NO AREA LISTED', 10, 51.504, -0.1, null],
			[1000006, 'JUST OUTSIDE', 1, 51.519, -0.1, false],
			[1000007, 'NOT GEOCODED', 1, null, null, false]
		]
	},
	'by-borough/E09000002.json': {
		borough: 'E09000002',
		columns: CHARITY_COLUMNS,
		rows: [[2000008, 'EAST PEER', 10, 51.55, 0.13, false]]
	},
	'profiles/08.json': {
		'2000008': {
			name: 'EAST PEER',
			income: 10,
			registered_borough: 'E09000002',
			lat: 51.55,
			lng: 0.13,
			areas: [],
			throughout_london: null,
			national: null,
			ukcat: [],
			shared_trustees: []
		}
	},
	'profiles/09.json': {},
	'provenance.json': [
		prov('ccew-register-2026-12-04'),
		prov('ccew-registered-address-postcodes-io-2026-12-04', 'registered_address'),
		prov('ukcat-test', 'modelled_estimate'),
		prov('ccew-shared-trustees-by-id-2026-12-04', 'administrative_count')
	]
};

const ASSET_COLUMNS = ['id', 'name', 'type', 'lat', 'lng', 'source', 'subtype'];
const ASSETS: Record<string, unknown> = {
	'summary.json': {
		unit: 'assets',
		as_of: '2026-12-04',
		types: [...REAL_ASSET_TYPES],
		columns: ['borough_code', 'borough_name', ...REAL_ASSET_TYPES, 'total'],
		rows: [
			[
				'E09000001',
				'City of London',
				...REAL_ASSET_TYPES.map((t) =>
					t === 'school' ? 2 : t === 'park_open_space' || t === 'transport_stop' ? 1 : 0
				),
				4
			]
		],
		shards: {
			columns: ['borough_code', 'path', 'count', 'bbox'],
			rows: [['E09000001', 'E09000001.json', 4, [-0.11, 51.49, -0.09, 51.53]]]
		},
		sources: { gias: ['dfe-gias'], osm: ['openstreetmap'], naptan: ['dft-naptan'] }
	},
	'E09000001.json': {
		borough_code: 'E09000001',
		columns: ASSET_COLUMNS,
		rows: [
			['gias:1', 'Alpha Primary School', 'school', 51.501, -0.1, 'gias', 'Primary school'],
			['osm:node/9', null, 'park_open_space', 51.502, -0.1, 'osm', 'Playground'],
			['naptan:1', 'Stop A', 'transport_stop', 51.503, -0.1, 'naptan', 'Bus stop'],
			['gias:2', 'Far School', 'school', 51.52, -0.1, 'gias', 'Secondary school']
		]
	},
	'provenance.json': [
		prov('dfe-gias'),
		prov('openstreetmap'),
		prov('dft-naptan'),
		prov('overture-places'),
		prov('ons-lad-2021-bgc', 'reference_geography')
	]
};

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
];
const SERVICES: Record<string, unknown> = {
	'services.json': {
		schema: 'place-services/1',
		retrieved_at: '2026-12-04',
		caveats: [],
		columns: SERVICE_COLUMNS,
		rows: [
			[
				'opensessions:svc:1',
				'Saturday parkrun',
				'Park Run Club',
				'https://example.org',
				51.501,
				-0.1,
				'E09000001',
				['activity:running', 'audience:children-young-people'],
				'Weekly, Sat 09:00–10:00',
				'https://opensessions.io/sessions/1'
			],
			[
				'opensessions:svc:2',
				'Drop-in session',
				null,
				null,
				51.502,
				-0.1,
				'E09000001',
				[],
				null,
				null
			],
			[
				'opensessions:svc:3',
				'Team sports',
				'Club',
				null,
				51.503,
				-0.1,
				'E09000001',
				['activity:football'],
				null,
				null
			],
			[
				'connectedkingston:svc:4',
				'Directory listing',
				'Org',
				null,
				51.5005,
				-0.1,
				'E09000021',
				['activity:dance'],
				null,
				'https://connectedkingston.uk/services/4'
			],
			['opensessions:svc:5', 'Far', 'Org', null, 51.53, -0.1, 'E09000001', [], null, null]
		]
	},
	'taxonomy.json': {
		columns: ['id', 'term', 'parent_id', 'vocabulary', 'n_services'],
		rows: [
			['activity:running-walking', 'Running and walking', null, 'activity', 1],
			[
				'activity:running',
				'Running (including parkrun)',
				'activity:running-walking',
				'activity',
				1
			],
			['activity:team-sports', 'Team sports', null, 'activity', 1],
			['activity:football', 'Football', 'activity:team-sports', 'activity', 1],
			['audience:children-young-people', 'Children and young people', null, 'audience', 1]
		]
	},
	'provenance.json': [prov('opensessions-oruk'), prov('ons-lad-2021-bgc', 'reference_geography')]
};

const FILES: Record<string, unknown> = {
	...Object.fromEntries(
		Object.entries(CHARITIES).map(([k, v]) => [`/place/data/charities/${k}`, v])
	),
	...Object.fromEntries(Object.entries(ASSETS).map(([k, v]) => [`/place/data/assets/${k}`, v])),
	...Object.fromEntries(Object.entries(SERVICES).map(([k, v]) => [`/place/data/services/${k}`, v]))
};

/** Fake fetch over FILES. `fail` lists URLs that answer HTTP 500. */
function fakeFetch(fail: string[] = []) {
	const requested: string[] = [];
	const fn = (async (input: RequestInfo | URL) => {
		const url = String(input);
		requested.push(url);
		if (fail.includes(url) || !(url in FILES)) return new Response('nope', { status: 500 });
		return new Response(JSON.stringify(FILES[url]), { status: 200 });
	}) as typeof fetch;
	return { fn, requested };
}

beforeEach(() => {
	clearCharitiesCache();
	clearAssetsCache();
	clearServicesCache();
});

describe('fetchCharitiesNear', () => {
	const ref = (number: string, over: Partial<CharityRef> = {}): CharityRef => ({
		id: `GB-CHC-${number}`,
		name: `Workspace ${number}`,
		number,
		...over
	});
	const known = {
		focus: ref('1000001', { lat: 51.501, lng: -0.1, href: 'https://opencharities.uk/ew/1000001' }),
		peers: [
			ref('1000004'), // no coordinates: located from the register rows near the centre
			ref('2000008'), // no coordinates, not near: located from its profile, outside the radius
			ref('2000009'), // no coordinates and no profile: unmapped
			ref('1000001', { lat: 51.501, lng: -0.1 }), // duplicate of the focus
			{ id: 'ew/odd', name: 'Odd ref', number: 'n/a' } // no number, no coordinates: unmapped
		]
	};

	it('lists workspace charities first, then other charities registered nearby', async () => {
		const { fn, requested } = fakeFetch();
		const r = await fetchCharitiesNear({ centre, radiusKm: 2 }, known, fn);
		expect(r.items.map((i) => [i.id, i.type])).toEqual([
			['charity-GB-CHC-1000001', 'focus'],
			['charity-GB-CHC-1000004', 'peer'],
			['register-1000003', 'national_charity'],
			['register-1000005', 'local_charity'],
			['register-1000002', 'local_charity']
		]);
		expect(r.total).toBe(5);
		expect(r.truncated).toBe(false);
		expect(r.outsideRadius).toBe(1);
		expect(r.unmapped).toBe(2);
		expect(r.countsByType).toEqual({ focus: 1, peer: 1, local_charity: 2, national_charity: 1 });
		// Only shards whose bounding box reaches the radius, plus the two profile lookups.
		expect(requested).not.toContain('/place/data/charities/by-borough/E09000002.json');
		expect(requested).toContain('/place/data/charities/profiles/08.json');
	});

	it('labels every charity as a registered address and keeps missing income as No data', async () => {
		const { fn } = fakeFetch();
		const r = await fetchCharitiesNear({ centre, radiusKm: 2 }, known, fn);
		for (const i of r.items) {
			expect(i.locationKind).toBe('registered_address');
			expect(i.sourceLabel).toBe('Charity register');
		}
		const byId = Object.fromEntries(r.items.map((i) => [i.id, i]));
		expect(byId['register-1000002'].detail).toBe('Latest income: No data');
		expect(byId['register-1000003'].detail).toBe('Latest income £0');
		expect(byId['register-1000002'].href).toBe(registerHref('1000002'));
		expect(byId['charity-GB-CHC-1000001'].href).toBe('https://opencharities.uk/ew/1000001');
		expect(byId['charity-GB-CHC-1000004'].lat).toBe(51.503);
	});

	it('cites the register export and the workspace lookups, never trustee or UK-CAT sources', async () => {
		const { fn } = fakeFetch();
		const r = await fetchCharitiesNear({ centre, radiusKm: 2 }, known, fn);
		expect(r.workspaceProvenance.map((p) => p.source_id)).toEqual(['around:charity-register']);
		expect(r.nearbyProvenance.map((p) => p.source_id)).toEqual([
			'ccew-register-2026-12-04',
			'ccew-registered-address-postcodes-io-2026-12-04'
		]);
		expect(r.provenance).toHaveLength(3);
		expect(r.provenance.some((p) => p.evidence_type === 'illustrative')).toBe(false);

		const none = await fetchCharitiesNear({ centre, radiusKm: 2 }, { focus: null, peers: [] }, fn);
		expect(none.workspaceProvenance).toEqual([]);
		expect(none.items.map((i) => i.type)).toEqual([
			'local_charity',
			'national_charity',
			'local_charity',
			'local_charity',
			'local_charity'
		]);
	});

	it('never lets nearby charities push workspace ones out of the limit', async () => {
		const { fn } = fakeFetch();
		const r = await fetchCharitiesNear({ centre, radiusKm: 2, limit: 2 }, known, fn);
		expect(r.items.map((i) => i.type)).toEqual(['focus', 'peer']);
		expect(r.truncated).toBe(true);
		expect(r.total).toBe(5);
		expect(r.countsByType.local_charity).toBe(2);
	});

	it('rejects when the register cannot be loaded', async () => {
		const { fn } = fakeFetch(['/place/data/charities/index.json']);
		await expect(fetchCharitiesNear({ centre, radiusKm: 2 }, known, fn)).rejects.toThrow();
	});
});

describe('fetchCommunityAssetsNear', () => {
	it('maps assets within the radius onto the real type vocabulary, nearest first', async () => {
		const { fn } = fakeFetch();
		const r = await fetchCommunityAssetsNear({ centre, radiusKm: 2 }, fn);
		expect(r.items.map((i) => [i.id, i.type])).toEqual([
			['asset-gias:1', 'school'],
			['asset-osm:node/9', 'park_open_space'],
			['asset-naptan:1', 'transport_stop']
		]);
		const [school, park] = r.items;
		expect(school).toMatchObject({
			name: 'Alpha Primary School',
			detail: 'Primary school',
			locationKind: 'asset_location',
			sourceLabel: 'DfE Get Information About Schools'
		});
		expect(park.name).toBe('Playground (no name listed)');
		// The export has no operator field: leave it out rather than claim it is unknown.
		expect('operator' in school).toBe(false);
		expect(Object.keys(r.countsByType).sort()).toEqual(ASSET_TYPES.map((t) => t.id).sort());
		expect(r.countsByType).toMatchObject({ school: 1, park_open_space: 1, gp_practice: 0 });
	});

	it('cites only the sources behind the rows shown', async () => {
		const { fn } = fakeFetch();
		const r = await fetchCommunityAssetsNear({ centre, radiusKm: 2 }, fn);
		expect(r.provenance.map((p) => p.source_id)).toEqual([
			'dfe-gias',
			'openstreetmap',
			'dft-naptan'
		]);
		const empty = await fetchCommunityAssetsNear(
			{ centre: { lat: 51.7, lng: -0.1 }, radiusKm: 1 },
			fn
		);
		expect(empty.items).toEqual([]);
		expect(empty.provenance.map((p) => p.source_id)).not.toContain('ons-lad-2021-bgc');
	});

	it('respects the limit and keeps exact counts', async () => {
		const { fn } = fakeFetch();
		const r = await fetchCommunityAssetsNear({ centre, radiusKm: 5, limit: 2 }, fn);
		expect(r.items).toHaveLength(2);
		expect(r.total).toBe(4);
		expect(r.truncated).toBe(true);
		expect(r.countsByType.school).toBe(2);
	});
});

describe('fetchServicesNear', () => {
	it('files Open Sessions services under top-level activity terms', async () => {
		const { fn } = fakeFetch();
		const r = await fetchServicesNear({ centre, radiusKm: 2 }, fn);
		expect(r.items.map((i) => [i.id, i.type])).toEqual([
			['service-opensessions:svc:1', 'activity:running-walking'],
			['service-opensessions:svc:2', OTHER_ACTIVITY],
			['service-opensessions:svc:3', 'activity:team-sports']
		]);
		const types = new Set(SERVICE_TYPES.map((t) => t.id));
		for (const i of r.items) {
			expect(types.has(i.type)).toBe(true);
			expect(i.locationKind).toBe('service_location');
			expect(i.sourceLabel).toBe('Open Sessions');
		}
		const [parkrun, dropIn, football] = r.items;
		expect(parkrun).toMatchObject({
			operator: 'Park Run Club',
			href: 'https://opensessions.io/sessions/1',
			detail:
				'Running (including parkrun) · Weekly, Sat 09:00–10:00 · For: Children and young people'
		});
		expect(dropIn.operator).toBeNull();
		expect(dropIn.detail).toBeNull();
		expect(football.detail).toBe('Football');
		expect(r.countsByType).toMatchObject({ 'activity:team-sports': 1, 'activity:dance': 0 });
		expect(r.provenance.map((p) => p.source_id)).toEqual(['opensessions-oruk']);
	});

	it('never shows Connected Kingston or Hounslow Connect listings', async () => {
		const { fn } = fakeFetch();
		const r = await fetchServicesNear({ centre, radiusKm: 2 }, fn);
		expect(r.items.some((i) => /kingston/i.test(`${i.id} ${i.href ?? ''}`))).toBe(false);
		expect(r.total).toBe(3);
	});

	it('still lists services when the taxonomy cannot be loaded', async () => {
		const { fn } = fakeFetch(['/place/data/services/taxonomy.json']);
		const r = await fetchServicesNear({ centre, radiusKm: 2 }, fn);
		expect(r.items).toHaveLength(3);
		expect(r.items.every((i) => i.type === OTHER_ACTIVITY)).toBe(true);
	});
});

describe('helpers', () => {
	it('reads charity numbers from CharityRef.number or a GB-CHC id', () => {
		expect(charityNumber({ id: 'x', number: ' 1078206 ' })).toBe('1078206');
		expect(charityNumber({ id: 'GB-CHC-210759', number: '' })).toBe('210759');
		expect(charityNumber({ id: 'ew/odd', number: 'SC012345' })).toBeNull();
	});

	it('walks a term up to its top-level activity', () => {
		const taxonomy = [
			{ id: 'activity:a', term: 'A', parent_id: null, vocabulary: 'activity', n_services: 1 },
			{
				id: 'activity:b',
				term: 'B',
				parent_id: 'activity:a',
				vocabulary: 'activity',
				n_services: 1
			},
			{
				id: 'activity:dance-ballet',
				term: 'Ballet',
				parent_id: 'activity:dance',
				vocabulary: 'activity',
				n_services: 1
			}
		];
		expect(serviceTypeOf(['audience:x', 'activity:dance-ballet'], taxonomy)).toBe('activity:dance');
		expect(serviceTypeOf(['activity:b'], taxonomy)).toBe(OTHER_ACTIVITY);
		expect(serviceTypeOf(['audience:x'], taxonomy)).toBe(OTHER_ACTIVITY);
	});
});
