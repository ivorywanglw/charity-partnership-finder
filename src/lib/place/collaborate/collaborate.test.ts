import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { clearCharitiesCache } from '#lib/place/real/charities.js';
import { clearFundersCache } from '#lib/place/real/funders.js';
import { clearIndicatorCache } from '#lib/place/real/indicators.js';
import { clearServicesCache } from '#lib/place/real/services.js';
import { LONDON_BOROUGHS } from '#lib/place/boroughs.js';
import { place } from '#lib/place/state.svelte.js';
import {
	MAPPED_INDICATOR_IDS,
	commonFunders,
	communityNeed,
	nearbyServices,
	sharedBoroughs,
	sharedTrusteeCount,
	tercileOf
} from './inputs.js';
import { clearPairOnMap, showPairOnMap } from './map.js';
import { NEED_INDICATORS } from './need-indicators.js';

// ---- a tiny fake fetch over in-memory files ----

type Files = Record<string, unknown>;

function clearCaches() {
	clearCharitiesCache();
	clearIndicatorCache();
	clearFundersCache();
	clearServicesCache();
}

/** Loaders cache by URL, so each fake fetch starts from empty caches. */
const fakeFetch = (files: Files) => {
	clearCaches();
	return (async (input: RequestInfo | URL) => {
		const url = String(input);
		return Object.hasOwn(files, url)
			? new Response(JSON.stringify(files[url]), { status: 200 })
			: new Response('not found', { status: 404 });
	}) as typeof fetch;
};

const prov = (source_id: string, evidence_type = 'administrative_count') => ({
	source_id,
	title: source_id,
	publisher: 'Test',
	source_url: '',
	licence: 'OGL',
	attribution: '',
	retrieved_at: '2026-12-04',
	as_of: '2026-12-04',
	resolution: 'borough',
	evidence_type
});

// Nine boroughs with values, so thirds are positions 1–3, 4–6 and 7–9.
const NINE = LONDON_BOROUGHS.slice(0, 9).map((b) => b.code);
const [B1, B2, B3, B4, B5, B6, B7, B8, B9] = NINE;
const OUTSIDE = LONDON_BOROUGHS[20].code;

/** Values 9 (worst) down to 1 by position, with optional overrides. */
function indicatorFile(id: string, overrides: Record<string, number | null> = {}) {
	const values: Record<string, [number | null, number | null, number | null] | null> = {};
	NINE.forEach((code, i) => (values[code] = [null, null, 9 - i]));
	for (const [code, v] of Object.entries(overrides)) values[code] = v === null ? [null, null, null] : [null, null, v];
	return { id, level: 'borough', basis: 'published', values, suppressed: [], flags: {}, flag_meanings: {} };
}

function meta(id: string) {
	return {
		id,
		label: `Label ${id}`,
		unit: 'proportion (0-1)',
		value_type: 'proportion',
		multiplier: null,
		native_resolution: 'borough',
		evidence_type: 'administrative_count',
		higher_is_worse: true,
		theme: 'work_skills',
		featured: false,
		period: '2021',
		source_id: `src-${id}`,
		related: [],
		levels: [{ level: 'borough', basis: 'published', file: `${id}.borough.json`, source_id: `src-${id}`, area_count: 9, area_vintage: '2021' }]
	};
}

type ProfileRow = {
	name: string;
	areas: string[];
	ukcat?: [string, string][];
	throughout_london?: boolean;
	shared_trustees?: [number, number, 'trustee_id' | 'name_match'][];
};

function files(opts: {
	focus: ProfileRow;
	partner: ProfileRow;
	unemployed?: Record<string, number | null>;
	employment?: Record<string, number | null> | 'absent';
	services?: unknown[][];
}): Files {
	const profile = (p: ProfileRow) => ({
		name: p.name,
		income: 1000,
		registered_borough: B9,
		// A registered address far from any declared borough: it must never be used.
		lat: 50.1,
		lng: -5.5,
		areas: p.areas,
		throughout_london: p.throughout_london ?? false,
		national: false,
		ukcat: p.ukcat ?? [['EC', 'Economic and community development']],
		shared_trustees: p.shared_trustees ?? []
	});
	const out: Files = {
		'/place/data/charities/profiles/01.json': { '1000001': profile(opts.focus) },
		'/place/data/charities/profiles/02.json': { '1000102': profile(opts.partner) },
		// Real data has all 100 shards; a charity outside the export is simply absent from its shard.
		'/place/data/charities/profiles/03.json': {},
		'/place/data/charities/provenance.json': [
			prov('ccew-register-2026-12-04', 'directory_listing'),
			prov('ukcat-test', 'modelled_estimate'),
			prov('ccew-shared-trustees-by-id-2026-12-04'),
			prov('ccew-shared-trustees-name-match-2026-12-04', 'modelled_estimate')
		],
		'/place/data/indicators/registry.json': {
			version: 1,
			themes: [],
			indicators: [meta('census21_unemployed'), meta('imd25_employment_score')],
			language_detail: {}
		},
		'/place/data/indicators/provenance.json': [prov('src-census21_unemployed'), prov('src-imd25_employment_score')],
		'/place/data/indicators/census21_unemployed.borough.json': indicatorFile('census21_unemployed', opts.unemployed),
		'/place/data/services/services.json': {
			columns: ['service_id', 'name', 'organisation_name', 'organisation_website', 'lat', 'lng', 'borough_code', 'taxonomy_terms', 'schedule_summary', 'url'],
			rows: opts.services ?? [],
			retrieved_at: '2026-12-04',
			caveats: []
		},
		'/place/data/services/provenance.json': [prov('opensessions-oruk', 'directory_listing'), prov('ons-lad-2021-bgc', 'reference_geography')]
	};
	if (opts.employment !== 'absent')
		out['/place/data/indicators/imd25_employment_score.borough.json'] = indicatorFile('imd25_employment_score', opts.employment);
	return out;
}

const FOCUS = { name: 'Focus Trust', number: '1000001' };
const PARTNER = { name: 'Partner Aid', number: '1000102' };

function keysDeep(value: unknown, out = new Set<string>()): Set<string> {
	if (Array.isArray(value)) value.forEach((v) => keysDeep(v, out));
	else if (value && typeof value === 'object')
		for (const [k, v] of Object.entries(value)) {
			out.add(k);
			keysDeep(v, out);
		}
	return out;
}

beforeEach(() => {
	clearCaches();
	clearPairOnMap();
});

describe('tercileOf', () => {
	const values = Object.fromEntries(NINE.map((c, i) => [c, 9 - i]));
	it('splits London boroughs with a value into thirds, worst first', () => {
		expect(tercileOf(B1, values, true)).toEqual({ tercile: 'top', position: 1, of: 9 });
		expect(tercileOf(B3, values, true)?.tercile).toBe('top');
		expect(tercileOf(B4, values, true)?.tercile).toBe('middle');
		expect(tercileOf(B6, values, true)?.tercile).toBe('middle');
		expect(tercileOf(B7, values, true)?.tercile).toBe('bottom');
		expect(tercileOf(B9, values, true)).toEqual({ tercile: 'bottom', position: 9, of: 9 });
	});
	it('respects the direction, ties and missing values', () => {
		expect(tercileOf(B1, values, false)?.tercile).toBe('bottom');
		expect(tercileOf(B2, { ...values, [B1]: 8 }, true)?.position).toBe(1);
		expect(tercileOf(B1, { ...values, [B1]: null }, true)).toBeNull();
		expect(tercileOf('E99999999', values, true)).toBeNull();
	});
});

describe('communityNeed', () => {
	const pair = (areasA: string[], areasB: string[]) => ({
		focus: { name: FOCUS.name, areas: areasA },
		partner: { name: PARTNER.name, areas: areasB }
	});

	it('is 1 when a relevant indicator is in the top third in a shared borough', async () => {
		const r = await communityNeed(FOCUS, PARTNER, fakeFetch(files({ ...pair([B2, B7], [B2]) })));
		expect(r.level).toBe(1);
		expect(r.sharedBoroughs).toEqual([B2]);
		expect(r.evidence[0]).toMatch(/^Method:/);
		expect(r.evidence.join(' ')).toContain('top third');
		expect(r.provenance.map((p) => p.source_id)).toContain('src-census21_unemployed');
	});

	it('is 0.5 for the middle third and 0 for the bottom third', async () => {
		expect((await communityNeed(FOCUS, PARTNER, fakeFetch(files(pair([B5], [B5]))))).level).toBe(0.5);
		expect((await communityNeed(FOCUS, PARTNER, fakeFetch(files(pair([B8], [B8, B1]))))).level).toBe(0);
	});

	it('is 0 when no borough is declared by both, and ignores registered addresses', async () => {
		const r = await communityNeed(FOCUS, PARTNER, fakeFetch(files(pair([B1], [B2]))));
		expect(r.level).toBe(0);
		expect(r.evidence.join(' ')).toContain('No London borough is declared by both');
	});

	it('is 0.5 when data is partial and nothing is in the top third', async () => {
		const r = await communityNeed(
			FOCUS,
			PARTNER,
			fakeFetch(files({ ...pair([B8], [B8]), employment: 'absent' }))
		);
		expect(r.level).toBe(0.5);
		expect(r.lookups.some((l) => l.status === 'not_loaded')).toBe(true);
	});

	it('returns level null with a reason when the data is missing, never a guess', async () => {
		const noValues = await communityNeed(
			FOCUS,
			PARTNER,
			fakeFetch(files({ ...pair([B4], [B4]), unemployed: { [B4]: null }, employment: { [B4]: null } }))
		);
		expect(noValues.level).toBeNull();
		expect(noValues.level === null && noValues.reason).toMatch(/No value is available/);

		const noProfile = await communityNeed(FOCUS, { name: 'Unknown', number: '1000203' }, fakeFetch(files(pair([B1], [B1]))));
		expect(noProfile.level).toBeNull();
		expect(noProfile.level === null && noProfile.reason).toMatch(/No London register profile/);

		const unmapped = await communityNeed(
			FOCUS,
			PARTNER,
			fakeFetch(
				files({
					focus: { name: 'A', areas: [B1], ukcat: [['AR', 'Arts']] },
					partner: { name: 'B', areas: [B1], ukcat: [['RL', 'Religion']] }
				})
			)
		);
		expect(unmapped.level).toBeNull();
	});

	it('treats Throughout London as declaring every borough', async () => {
		const r = await communityNeed(
			FOCUS,
			PARTNER,
			fakeFetch(files({ focus: { name: 'A', areas: [], throughout_london: true }, partner: { name: 'B', areas: [B3] } }))
		);
		expect(r.sharedBoroughs).toEqual([B3]);
		expect(r.level).toBe(1);
	});
});

describe('evidence providers', () => {
	it('sharedBoroughs is documented, from declared areas', async () => {
		const f = await sharedBoroughs(FOCUS, PARTNER, fakeFetch(files({ focus: { name: 'A', areas: [B1, B2] }, partner: { name: 'B', areas: [B2, OUTSIDE] } })));
		expect(f?.status).toBe('documented');
		expect(f?.boroughs.map((b) => b.code)).toEqual([B2]);
	});

	it('sharedTrusteeCount returns counts only: documented by ID, inferred by name', async () => {
		const facts = await sharedTrusteeCount(
			FOCUS,
			PARTNER,
			fakeFetch(
				files({
					focus: { name: 'A', areas: [B1], shared_trustees: [[1000102, 2, 'trustee_id'], [1000102, 1, 'name_match'], [1000999, 4, 'trustee_id']] },
					partner: { name: 'B', areas: [B1] }
				})
			)
		);
		expect(facts?.map((f) => [f.status, f.count])).toEqual([
			['documented', 2],
			['inferred', 1]
		]);
		// No trustee names or IDs anywhere in the output.
		for (const k of keysDeep(facts)) expect(k).not.toMatch(/name|trustee_?id|person|director/i);
		for (const f of facts ?? []) expect(Object.keys(f).sort()).toEqual(['count', 'evidence', 'kind', 'method', 'provenance', 'status']);
	});

	it('commonFunders wraps the funder data and is documented', async () => {
		const cols = ['funder_id', 'grants_5y', 'amount_5y_gbp', 'grants_all', 'amount_all_gbp', 'first_year', 'last_year'];
		const fetchFn = fakeFetch({
			'/place/data/funders/by-recipient/01.json': { columns: cols, recipients: { 'GB-CHC-1000001': [['F1', 2, 5000, 3, 9000, 2019, 2025]] } },
			'/place/data/funders/by-recipient/02.json': { columns: cols, recipients: { 'GB-CHC-1000102': [['F1', 1, 2000, 1, 2000, 2024, 2024]] } },
			'/place/data/funders/funders.json': { F1: 'Example Foundation' },
			'/place/data/funders/provenance.json': [prov('grantnav-london')]
		});
		const f = await commonFunders(FOCUS, PARTNER, fetchFn);
		expect(f?.status).toBe('documented');
		expect(f?.funders).toEqual([{ funderId: 'F1', funderName: 'Example Foundation', grantsFocus: 2, grantsPartner: 1 }]);
		expect(await commonFunders(FOCUS, { name: 'X', number: 'not-a-number' }, fetchFn)).toBeNull();
	});

	it('nearbyServices is inferred and Open Sessions only', async () => {
		const fetchFn = fakeFetch(
			files({
				...pair([B1], [B1]),
				services: [['opensessions:svc:1', 'Job club', 'Partner Aid', null, 51.6, -0.2, B1, [], 'Weekly', 'https://opensessions.io/sessions/1']]
			})
		);
		const f = await nearbyServices(PARTNER, fetchFn);
		expect(f?.status).toBe('inferred');
		expect(f?.confidence).toBeGreaterThanOrEqual(0.6);
		expect(f?.provenance.map((p) => p.source_id)).toEqual(['opensessions-oruk']);
		expect(await nearbyServices({ name: 'Nobody Here', number: '1' }, fetchFn)).toBeNull();
	});

	function pair(a: string[], b: string[]) {
		return { focus: { name: FOCUS.name, areas: a }, partner: { name: PARTNER.name, areas: b } };
	}
});

describe('no score fields', () => {
	it('inputs and facts carry levels and evidence, never a score', async () => {
		const fetchFn = fakeFetch(
			files({ focus: { name: FOCUS.name, areas: [B2] }, partner: { name: PARTNER.name, areas: [B2], shared_trustees: [[1000001, 1, 'trustee_id']] } })
		);
		const outputs = await Promise.all([
			communityNeed(FOCUS, PARTNER, fetchFn),
			sharedBoroughs(FOCUS, PARTNER, fetchFn),
			sharedTrusteeCount(FOCUS, PARTNER, fetchFn)
		]);
		for (const k of keysDeep(outputs)) expect(k).not.toMatch(/score|weight|total|rank|points/i);
	});
});

describe('showPairOnMap', () => {
	it('draws between a service location and a declared borough centre, never a registered address', async () => {
		const fetchFn = fakeFetch(
			files({
				focus: { name: FOCUS.name, areas: [B1] },
				partner: { name: PARTNER.name, areas: [B4, B6] },
				services: [['opensessions:svc:9', 'Drop-in', 'Focus Trust', null, 51.55, -0.1, B1, [], null, null]]
			})
		);
		const r = await showPairOnMap(FOCUS, PARTNER, { fetchFn, status: 'inferred' });
		expect(r.published).toBe(true);
		if (!r.published) return;
		expect(r.from).toMatchObject({ kind: 'service_location', lat: 51.55, lng: -0.1 });
		const b4 = LONDON_BOROUGHS.find((b) => b.code === B4)!;
		expect(r.to).toMatchObject({ kind: 'borough_centroid', lat: b4.lat, lng: b4.lng });
		const line = place.layers.find((l) => l.id === 'collaborate:pair-line');
		expect(line?.kind === 'lines' && line.lines[0]).toMatchObject({ from: [51.55, -0.1], to: [b4.lat, b4.lng], status: 'inferred' });
		for (const l of place.layers)
			if (l.kind === 'points') for (const p of l.points) expect([p.lat, p.lng]).not.toEqual([50.1, -5.5]);
		clearPairOnMap();
		expect(place.layers.filter((l) => l.id.startsWith('collaborate:'))).toEqual([]);
	});

	it('publishes nothing when a charity has no service location or declared borough', async () => {
		const fetchFn = fakeFetch(files({ focus: { name: FOCUS.name, areas: [] }, partner: { name: PARTNER.name, areas: [B1] } }));
		const r = await showPairOnMap(FOCUS, PARTNER, { fetchFn });
		expect(r.published).toBe(false);
		expect(place.layers.filter((l) => l.id.startsWith('collaborate:'))).toEqual([]);
	});
});

describe('need-indicator table', () => {
	it('has an owner and rationale on every row, and only real borough need indicators', () => {
		const registry = JSON.parse(
			readFileSync(new URL('../../../../static/place/data/indicators/registry.json', import.meta.url), 'utf8')
		) as { indicators: { id: string; higher_is_worse: boolean | null; levels: { level: string }[] }[] };
		for (const row of NEED_INDICATORS) {
			expect(row.owner).toBe('TBC');
			expect(row.rationale.length).toBeGreaterThan(20);
			expect(row.ukcat).toMatch(/^[A-Z]{2}$/);
		}
		for (const id of MAPPED_INDICATOR_IDS) {
			const meta = registry.indicators.find((i) => i.id === id);
			expect(meta, id).toBeDefined();
			expect(meta!.higher_is_worse, id).toBe(true);
			expect(meta!.levels.map((l) => l.level), id).toContain('borough');
		}
	});
});
