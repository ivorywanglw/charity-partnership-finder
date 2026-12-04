import { beforeEach, describe, expect, it } from 'vitest';
import { clearCharitiesCache } from '../../real/charities.js';
import { clearFundersCache } from '../../real/funders.js';
import type { CharityRef, Provenance } from '../../types.js';
import {
	DEFAULT_WINDOW,
	MAX_OUTSIDE_NODES,
	getNetwork,
	grantPeriod,
	periodText,
	type NetworkResult
} from './data.js';

// ------------------------------------------------------------------ tiny fixture in the published shapes

type Link = [number, number, 'trustee_id' | 'name_match'];

const profile = (name: string, shared_trustees: Link[] = []) => ({
	name,
	income: 1000,
	registered_borough: 'E09000019',
	lat: 51.5,
	lng: -0.1,
	areas: ['E09000019'],
	throughout_london: false,
	national: false,
	ukcat: [],
	shared_trustees
});

const prov = (
	source_id: string,
	evidence_type: Provenance['evidence_type'] = 'administrative_count'
): Provenance => ({
	source_id,
	title: source_id,
	publisher: `Publisher of ${source_id}`,
	source_url: 'https://example.org',
	licence: 'OGL-UK-3.0',
	attribution: 'Attribution',
	retrieved_at: '2026-12-04',
	as_of: '2026-12-04',
	resolution: 'charity',
	evidence_type
});

const FUNDER_COLUMNS = [
	'funder_id',
	'grants_5y',
	'amount_5y_gbp',
	'grants_all',
	'amount_all_gbp',
	'first_year',
	'last_year'
];

/** 13 charities outside the peer set, all in profile shard 05, linked to peer A. */
const OUTSIDE = Array.from({ length: 13 }, (_, i) => 1000005 + i * 100);

const C = '/place/data/charities';
const F = '/place/data/funders';

const BASE: Record<string, unknown> = {
	[`${C}/index.json`]: {
		as_of: '2026-12-04',
		columns: [],
		boroughs: { columns: ['code', 'name', 'charities', 'geocoded', 'bbox'], rows: [] },
		profile_shards: 100,
		totals: {
			london_charities: 6,
			registered_in_london_borough: 6,
			not_registered_in_london_borough: 0
		}
	},
	[`${C}/provenance.json`]: [
		prov('ccew-register-2026-12-04', 'directory_listing'),
		prov('ccew-registered-address-postcodes-io-2026-12-04', 'registered_address'),
		prov('ukcat-ab48ff3a', 'modelled_estimate'),
		prov('ccew-shared-trustees-by-id-2026-12-04'),
		prov('ccew-shared-trustees-name-match-2026-12-04', 'modelled_estimate'),
		prov('place-charities-provision-2026-12-04')
	],
	// Centre 1000001: trustees with peer A (by ID and by name) and with 1000099 outside the peer set.
	[`${C}/profiles/01.json`]: {
		'1000001': profile('CENTRE CHARITY', [
			[1000002, 2, 'trustee_id'],
			[1000099, 1, 'trustee_id'],
			[1000002, 1, 'name_match']
		])
	},
	// Peer A 1000002: back to the centre, to peer B, to 1000099 (directly linked to the centre) and 13 outside.
	[`${C}/profiles/02.json`]: {
		'1000002': profile('PEER A', [
			[1000001, 2, 'trustee_id'],
			[1000003, 1, 'trustee_id'],
			[1000099, 1, 'trustee_id'],
			...OUTSIDE.map((n): Link => [n, 1, 'name_match']),
			[1000001, 1, 'name_match']
		])
	},
	[`${C}/profiles/03.json`]: { '1000003': profile('PEER B', [[1000002, 1, 'trustee_id']]) },
	[`${C}/profiles/04.json`]: { '1000004': profile('PEER C') },
	// Peer D 2000000 is not a London charity: shard 00 has no entry for it.
	[`${C}/profiles/00.json`]: {},
	[`${C}/profiles/05.json`]: Object.fromEntries(
		OUTSIDE.map((n, i) => [String(n), profile(`OUTSIDE ${i + 1}`)])
	),

	[`${F}/index.json`]: {
		as_of: '2026-12-04',
		columns: FUNDER_COLUMNS,
		currency: 'GBP',
		shard: { key: 'mod 100', path: 'by-recipient/{key}.json', count: 100 },
		source_sha256: 'x',
		statistics: {},
		windows: {
			'5y': { start: '2021-12-05', end_exclusive: '2026-12-05', label: 'five years' },
			all: { start: null, end_exclusive: '2026-12-05', label: 'all' }
		}
	},
	[`${F}/funders.json`]: { F1: 'Funder One', F2: 'Funder Two', F3: 'Funder Three' },
	[`${F}/provenance.json`]: [
		prov('grantnav-london'),
		prov('ccew-register-2026-12-04', 'directory_listing')
	],
	[`${F}/by-recipient/01.json`]: {
		columns: FUNDER_COLUMNS,
		recipients: {
			'GB-CHC-1000001': [
				['F1', 2, 2000, 3, 3000, 2019, 2024],
				// Only before the five-year window.
				['F2', 0, 0, 1, 500, 2014, 2014]
			]
		}
	},
	[`${F}/by-recipient/02.json`]: {
		columns: FUNDER_COLUMNS,
		recipients: { 'GB-CHC-1000002': [['F3', 1, 100, 1, 100, 2023, 2023]] }
	},
	[`${F}/by-recipient/03.json`]: {
		columns: FUNDER_COLUMNS,
		recipients: { 'GB-CHC-1000003': [['F3', 2, 200, 2, 200, 2022, 2024]] }
	},
	[`${F}/by-recipient/04.json`]: {
		columns: FUNDER_COLUMNS,
		recipients: {
			'GB-CHC-1000004': [
				['F2', 1, 700, 1, 700, 2022, 2022],
				['F1', 1, 900, 1, 900, 2025, 2025]
			]
		}
	},
	[`${F}/by-recipient/00.json`]: { columns: FUNDER_COLUMNS, recipients: {} }
};

let files: Record<string, unknown> = BASE;
let requests: string[] = [];
let fail = new Set<string>();

const fakeFetch = (async (input: RequestInfo | URL) => {
	const url = String(input);
	requests.push(url);
	if (fail.has(url)) return new Response('boom', { status: 503 });
	if (!(url in files)) return new Response('not found', { status: 404 });
	return new Response(JSON.stringify(files[url]), {
		headers: { 'content-type': 'application/json' }
	});
}) as typeof fetch;

beforeEach(() => {
	clearCharitiesCache();
	clearFundersCache();
	files = BASE;
	requests = [];
	fail = new Set();
});

const centre: CharityRef = { id: 'GB-CHC-1000001', name: 'Centre Charity', number: '1000001' };
const peers: CharityRef[] = [
	{ id: 'GB-CHC-1000002', name: 'Peer A', number: '1000002' },
	{ id: 'GB-CHC-1000003', name: 'Peer B', number: '1000003' },
	{ id: 'GB-CHC-1000004', name: 'Peer C', number: '1000004' },
	{ id: 'GB-CHC-2000000', name: 'Peer D', number: '2000000' }
];

const edge = (r: NetworkResult, id: string) => r.edges.find((e) => e.id === id);

// ------------------------------------------------------------------ tests

describe('grant period', () => {
	const windows = BASE[`${F}/index.json`] as { windows: Parameters<typeof grantPeriod>[1] };

	it('reads the window dates from the funders export', () => {
		expect(grantPeriod('5y', windows.windows)).toEqual({
			window: '5y',
			from: '2021-12-05',
			to: '2026-12-04'
		});
		expect(grantPeriod('all', windows.windows)).toEqual({
			window: 'all',
			from: null,
			to: '2026-12-04'
		});
		expect(periodText(grantPeriod('5y', windows.windows))).toBe(
			'between 2021-12-05 and 2026-12-04'
		);
		expect(periodText(grantPeriod('all', windows.windows))).toBe('in any year up to 2026-12-04');
	});
});

describe('getNetwork (real loaders, fake fetch)', () => {
	it('is real data with real sources, defaulting to the five-year grant period', async () => {
		const r = await getNetwork(centre, peers, { fetchFn: fakeFetch });
		expect(r.illustrative).toBe(false);
		expect(r.edges.every((e) => e.illustrative === false)).toBe(true);
		expect(r.period).toEqual({ window: DEFAULT_WINDOW, from: '2021-12-05', to: '2026-12-04' });
		expect(r.trusteesAsOf).toBe('2026-12-04');
		// Register and shared-trustee sources, then funders; deduplicated; no UK-CAT, provision or illustrative.
		expect(r.provenance.map((p) => p.source_id)).toEqual([
			'ccew-register-2026-12-04',
			'ccew-shared-trustees-by-id-2026-12-04',
			'ccew-shared-trustees-name-match-2026-12-04',
			'grantnav-london'
		]);
		expect(r.provenance.some((p) => p.evidence_type === 'illustrative')).toBe(false);
	});

	it('keeps No data (not covered) distinct from covered', async () => {
		const r = await getNetwork(centre, peers, { fetchFn: fakeFetch });
		expect(r.coverage).toEqual({
			'GB-CHC-1000001': { trustees: true, grants: true },
			'GB-CHC-1000002': { trustees: true, grants: true },
			'GB-CHC-1000003': { trustees: true, grants: true },
			'GB-CHC-1000004': { trustees: true, grants: true },
			// Not a London charity in the register export, and no 360Giving grant to it.
			'GB-CHC-2000000': { trustees: false, grants: false }
		});
	});

	it('returns shared-trustee counts per method: trustee ID documented, name match inferred', async () => {
		const r = await getNetwork(centre, peers, { fetchFn: fakeFetch });
		const byId = edge(r, 'shared_trustees:trustee_id:GB-CHC-1000001:GB-CHC-1000002')!;
		expect(byId).toMatchObject({
			type: 'shared_trustees',
			count: 2,
			method: 'trustee_id',
			status: 'documented'
		});
		expect(byId.evidence).toContain('trustee ID');
		const byName = edge(r, 'shared_trustees:name_match:GB-CHC-1000001:GB-CHC-1000002')!;
		expect(byName).toMatchObject({ count: 1, method: 'name_match', status: 'inferred' });
		expect(byName.evidence).toContain('may be different people');
		expect(byId.funders).toBeUndefined();
	});

	it("returns common funders in the window with names and each side's grant counts", async () => {
		const five = await getNetwork(centre, peers, { fetchFn: fakeFetch });
		const cf = edge(five, 'common_funders:GB-CHC-1000001:GB-CHC-1000004')!;
		expect(cf).toMatchObject({ type: 'common_funders', count: 1, status: 'documented' });
		expect(cf.funders).toEqual([
			{
				id: 'F1',
				name: 'Funder One',
				a: { grants: 2, amountGbp: 2000 },
				b: { grants: 1, amountGbp: 900 }
			}
		]);
		expect(cf.evidence).toContain('between 2021-12-05 and 2026-12-04');
		// Peer A has grants but none from a funder of this charity: a real zero, so no edge.
		expect(edge(five, 'common_funders:GB-CHC-1000001:GB-CHC-1000002')).toBeUndefined();

		const all = await getNetwork(centre, peers, { window: 'all', fetchFn: fakeFetch });
		const cfAll = edge(all, 'common_funders:GB-CHC-1000001:GB-CHC-1000004')!;
		// Alphabetical by funder name, not ranked.
		expect(cfAll.funders?.map((f) => f.name)).toEqual(['Funder One', 'Funder Two']);
		expect(cfAll.count).toBe(2);
		expect(all.period.from).toBeNull();
	});

	it('finds first- and second-degree charities, in and outside the peer set', async () => {
		const r = await getNetwork(centre, peers, { fetchFn: fakeFetch });
		const degree = Object.fromEntries(r.nodes.map((n) => [n.id, [n.degree, n.inPeerSet, n.name]]));
		expect(degree['GB-CHC-1000001']).toEqual([0, false, 'CENTRE CHARITY']);
		expect(degree['GB-CHC-1000002']).toEqual([1, true, 'PEER A']);
		expect(degree['GB-CHC-1000004']).toEqual([1, true, 'PEER C']);
		// Peer B: through peer A, by shared trustee and by common funder.
		expect(degree['GB-CHC-1000003']).toEqual([2, true, 'PEER B']);
		expect(edge(r, 'shared_trustees:trustee_id:GB-CHC-1000002:GB-CHC-1000003')?.count).toBe(1);
		expect(edge(r, 'common_funders:GB-CHC-1000002:GB-CHC-1000003')?.funders?.[0]).toMatchObject({
			name: 'Funder Three',
			a: { grants: 1 },
			b: { grants: 2 }
		});
		// Peer D has no data and no connection.
		expect(degree['GB-CHC-2000000']).toBeUndefined();
		// Outside the peer set: names from the register, capped, the rest counted.
		const outside = r.nodes.filter((n) => !n.inPeerSet && n.degree === 2);
		expect(outside).toHaveLength(MAX_OUTSIDE_NODES);
		expect(outside[0]).toEqual({
			id: 'GB-CHC-1000005',
			name: 'OUTSIDE 1',
			number: '1000005',
			degree: 2,
			inPeerSet: false
		});
		expect(r.outsideNotShown).toBe(OUTSIDE.length - MAX_OUTSIDE_NODES);
		expect(edge(r, 'shared_trustees:name_match:GB-CHC-1000002:GB-CHC-1000005')?.status).toBe(
			'inferred'
		);
		// 1000099 shares trustees with this charity directly, so it is counted, not shown as second degree.
		expect(r.outsideDirect).toBe(1);
		expect(r.nodes.some((n) => n.id === 'GB-CHC-1000099')).toBe(false);
		expect(requests).not.toContain(`${C}/profiles/99.json`);
	});

	it('only returns positive counts on edges between known nodes', async () => {
		const r = await getNetwork(centre, peers, { fetchFn: fakeFetch });
		const known = new Set(r.nodes.map((n) => n.id));
		expect(r.edges.length).toBeGreaterThan(0);
		for (const e of r.edges) {
			expect(e.count).toBeGreaterThan(0);
			expect(known.has(e.source) && known.has(e.target)).toBe(true);
			if (e.type === 'common_funders') expect(e.funders).toHaveLength(e.count);
		}
		expect(new Set(r.edges.map((e) => e.id)).size).toBe(r.edges.length);
	});

	it('never carries trustee names or IDs (counts and method only)', async () => {
		const r = await getNetwork(centre, peers, { fetchFn: fakeFetch });
		const allowed = new Set([
			'id',
			'source',
			'target',
			'type',
			'count',
			'method',
			'funders',
			'status',
			'evidence',
			'illustrative'
		]);
		for (const e of r.edges) for (const k of Object.keys(e)) expect(allowed.has(k)).toBe(true);
		for (const n of r.nodes)
			expect(Object.keys(n).sort()).toEqual(['degree', 'id', 'inPeerSet', 'name', 'number']);
		expect(JSON.stringify(r).toLowerCase()).not.toMatch(/trustee_?name|"trustees":\s*\[/);
	});

	it('accepts workspace ids as strings, drops duplicates and this charity, and skips non-charity ids', async () => {
		const r = await getNetwork(
			'GB-CHC-1000001',
			['GB-CHC-1000001', 'GB-CHC-1000004', 'GB-CHC-1000004', 'seed-7'],
			{
				fetchFn: fakeFetch
			}
		);
		expect(Object.keys(r.coverage)).toEqual(['GB-CHC-1000001', 'GB-CHC-1000004', 'seed-7']);
		expect(r.coverage['seed-7']).toEqual({ trustees: false, grants: false });
		expect(r.nodes.filter((n) => n.id === 'GB-CHC-1000001')).toHaveLength(1);
		expect(r.nodes.map((n) => n.id)).toContain('GB-CHC-1000004');
	});

	it('shows No data everywhere when this charity is not in the exports', async () => {
		const r = await getNetwork({ id: 'GB-CHC-2000000', number: '2000000' }, peers.slice(0, 3), {
			fetchFn: fakeFetch
		});
		expect(r.coverage['GB-CHC-2000000']).toEqual({ trustees: false, grants: false });
		expect(r.edges).toEqual([]);
		expect(r.nodes).toHaveLength(1);
		expect(r.outsideDirect).toBe(0);
	});

	it('rejects when a data file cannot be loaded, so the section can say so', async () => {
		fail.add(`${C}/profiles/02.json`);
		await expect(getNetwork(centre, peers, { fetchFn: fakeFetch })).rejects.toThrow(/503/);
	});

	it("with no peers, fetches only this charity's shards and the small index files", async () => {
		const r = await getNetwork(centre, [], { fetchFn: fakeFetch });
		expect(r.nodes).toHaveLength(1);
		expect(r.outsideDirect).toBe(2);
		expect([...new Set(requests)].sort()).toEqual([
			`${C}/index.json`,
			`${C}/profiles/01.json`,
			`${C}/provenance.json`,
			`${F}/by-recipient/01.json`,
			`${F}/funders.json`,
			`${F}/index.json`,
			`${F}/provenance.json`
		]);
	});
});
