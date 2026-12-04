import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
	INDICATORS_BASE,
	areaStatus,
	availableLevels,
	clearIndicatorCache,
	getIndicator,
	getIndicatorMeta,
	getMainLanguageDetail,
	listAreas,
	listIndicators,
	listThemes,
	provenance
} from './indicators.js';

// A tiny fixture in the same shape as static/place/data/indicators/*. Not the real files.
const prov = (source_id: string, resolution: string) => ({
	source_id,
	title: `Title ${source_id}`,
	publisher: 'Publisher',
	source_url: `https://example.org/${source_id}`,
	licence: 'OGL-UK-3.0',
	attribution: 'Contains public sector information licensed under the Open Government Licence v3.0.',
	retrieved_at: '2026-12-04',
	as_of: '2025-01-01',
	period: 'Census Day, 21 March 2021',
	resolution,
	method: 'Source method.',
	evidence_type: 'survey_estimate'
});

const FIXTURE: Record<string, unknown> = {
	'registry.json': {
		version: 1,
		themes: [
			{ id: 'health_disability_care', label: 'Health, disability and care' },
			{ id: 'income_poverty', label: 'Income and poverty' }
		],
		indicators: [
			{
				id: 'census21_bad_health',
				label: 'Residents in bad or very bad health',
				unit: 'proportion (0-1)',
				value_type: 'proportion',
				multiplier: 1,
				native_resolution: 'lsoa',
				evidence_type: 'survey_estimate',
				higher_is_worse: true,
				theme: 'health_disability_care',
				featured: true,
				period: '2021-03-21',
				source_id: 'ons-census21-ts037',
				related: [],
				levels: [
					{ level: 'lsoa', basis: 'published', file: 'census21_bad_health.lsoa.json', source_id: 'ons-census21-ts037', area_count: 3, area_vintage: 'LSOA 2021' },
					{
						level: 'borough',
						basis: 'derived',
						file: 'census21_bad_health.borough.json',
						source_id: 'ons-census21-ts037',
						area_count: 1,
						area_vintage: 'Local authority',
						method: 'Sum of LSOA numerators / sum of LSOA denominators.',
						resolution: 'borough (derived from LSOA 2021 counts)',
						derived_from: 'lsoa'
					}
				]
			},
			{
				id: 'dwp_cilif_rel_bhc',
				label: 'Children in relative low income families',
				unit: 'proportion (0-1)',
				value_type: 'proportion',
				multiplier: 1,
				native_resolution: 'ward',
				evidence_type: 'modelled_estimate',
				higher_is_worse: true,
				theme: 'income_poverty',
				featured: true,
				period: 'FYE 2025',
				source_id: 'dwp-cilif-fye2025',
				related: [],
				levels: [
					{ level: 'ward', basis: 'published', file: 'dwp_cilif_rel_bhc.ward.json', source_id: 'dwp-cilif-fye2025', area_count: 4, area_vintage: 'Electoral ward May 2024 (WD24)' },
					{ level: 'borough', basis: 'published', file: 'dwp_cilif_rel_bhc.borough.json', source_id: 'dwp-cilif-fye2025', area_count: 1, area_vintage: 'Local authority April 2023', method: 'Official local-authority figure.' }
				]
			},
			{
				id: 'imd25_imd_rank',
				label: 'IMD rank',
				unit: 'rank',
				value_type: 'rank',
				multiplier: null,
				native_resolution: 'lsoa',
				evidence_type: 'composite_index',
				higher_is_worse: false,
				theme: 'deprivation_index',
				featured: false,
				period: 'IoD2025',
				source_id: 'mhclg-iod2025-lsoa',
				related: [],
				levels: [{ level: 'lsoa', basis: 'published', file: 'imd25_imd_rank.lsoa.json', source_id: 'mhclg-iod2025-lsoa', area_count: 1, area_vintage: 'LSOA 2021' }]
			}
		],
		language_detail: {
			id: 'c21_mainlang_detail',
			label: 'Main language, detailed category',
			unit: 'proportion (0-1)',
			level: 'borough',
			file: 'c21_mainlang_detail.borough.json',
			source_id: 'ons-census21-ts024',
			period: '2021-03-21',
			note: 'Do not add subtotals to their children.'
		}
	},
	'provenance.json': [
		prov('dwp-cilif-fye2025', 'Electoral ward (May 2024); local authority (April 2023)'),
		prov('ons-census21-ts024', 'local authority (LTLA 2021)'),
		prov('ons-census21-ts037', 'LSOA 2021')
		// mhclg-iod2025-lsoa deliberately missing
	],
	'census21_bad_health.lsoa.json': {
		id: 'census21_bad_health',
		level: 'lsoa',
		basis: 'published',
		columns: ['numerator', 'denominator', 'value'],
		values: { E01000001: [12, 1473, 0.008147], E01000002: [0, 1384, 0], E01000003: [7, 1500, 0.004667] },
		suppressed: [],
		flags: {},
		flag_meanings: {}
	},
	'census21_bad_health.borough.json': {
		id: 'census21_bad_health',
		level: 'borough',
		basis: 'derived',
		columns: ['numerator', 'denominator', 'value'],
		values: { E09000001: [19, 4357, 0.004361] },
		suppressed: [],
		flags: {},
		flag_meanings: {}
	},
	'dwp_cilif_rel_bhc.ward.json': {
		id: 'dwp_cilif_rel_bhc',
		level: 'ward',
		basis: 'published',
		columns: ['numerator', 'denominator', 'value'],
		values: {
			E05009288: [5, null, null],
			E05009291: null,
			E05009300: [40, 200, 0.2],
			E05009301: [0, 150, 0]
		},
		suppressed: ['E05009291'],
		flags: { E05009288: '[x]', E05009291: '[low]' },
		flag_meanings: { '[x]': 'not available', '[low]': 'nil or negligible' }
	},
	'dwp_cilif_rel_bhc.borough.json': {
		id: 'dwp_cilif_rel_bhc',
		level: 'borough',
		basis: 'published',
		columns: ['numerator', 'denominator', 'value'],
		values: { E09000001: [45, 360, 0.125] },
		suppressed: [],
		flags: {},
		flag_meanings: {}
	},
	'imd25_imd_rank.lsoa.json': {
		id: 'imd25_imd_rank',
		level: 'lsoa',
		basis: 'published',
		values: { E01000001: [null, null, 12345] },
		suppressed: [],
		flags: {},
		flag_meanings: {}
	},
	'areas.ward.json': {
		level: 'ward',
		columns: ['name', 'borough_code'],
		rows: { E05009288: ['Aldersgate', 'E09000001'], E05009291: ['Billingsgate', 'E09000001'] }
	},
	'c21_mainlang_detail.borough.json': {
		id: 'c21_mainlang_detail',
		level: 'borough',
		basis: 'published',
		categories: {
			columns: ['code', 'label', 'group', 'is_group_subtotal'],
			rows: [
				['african_language', 'African language', 'African language', true],
				['african_language_somali', 'Somali', 'African language', false],
				['arabic', 'Arabic', 'Arabic', false]
			]
		},
		denominators: { E09000001: 8450, E09000002: null },
		numerators: { E09000001: [23, 0, null], E09000002: [10, 5, 1] }
	}
};

function fakeFetch(files: Record<string, unknown> = FIXTURE) {
	const calls: string[] = [];
	const fn = vi.fn(async (input: RequestInfo | URL) => {
		const url = String(input);
		calls.push(url);
		const name = url.startsWith(`${INDICATORS_BASE}/`) ? url.slice(INDICATORS_BASE.length + 1) : '';
		if (!(name in files)) return new Response('not found', { status: 404 });
		return new Response(JSON.stringify(files[name]), { status: 200, headers: { 'content-type': 'application/json' } });
	});
	return { fetchFn: fn as unknown as typeof fetch, calls };
}

beforeEach(() => clearIndicatorCache());
afterEach(() => vi.unstubAllGlobals());

describe('import', () => {
	it('fetches nothing at import time', async () => {
		const spy = vi.fn();
		vi.stubGlobal('fetch', spy);
		vi.resetModules();
		await import('./indicators.js');
		expect(spy).not.toHaveBeenCalled();
	});
});

describe('registry', () => {
	it('lists indicators and themes with their metadata', async () => {
		const { fetchFn } = fakeFetch();
		const list = await listIndicators(fetchFn);
		expect(list.map((i) => i.id)).toEqual(['census21_bad_health', 'dwp_cilif_rel_bhc', 'imd25_imd_rank']);
		expect(list[0]).toMatchObject({ native_resolution: 'lsoa', evidence_type: 'survey_estimate', multiplier: 1 });
		expect((await listThemes(fetchFn)).map((t) => t.id)).toEqual(['health_disability_care', 'income_poverty']);
		expect(await getIndicatorMeta('nope', fetchFn)).toBeNull();
	});

	it('reports available levels, native first, and none for an unknown id', async () => {
		const { fetchFn } = fakeFetch();
		expect(await availableLevels('census21_bad_health', fetchFn)).toEqual(['lsoa', 'borough']);
		expect(await availableLevels('dwp_cilif_rel_bhc', fetchFn)).toEqual(['ward', 'borough']);
		expect(await availableLevels('imd25_imd_rank', fetchFn)).toEqual(['lsoa']);
		expect(await availableLevels('unknown', fetchFn)).toEqual([]);
	});

	it('returns provenance for every source', async () => {
		const { fetchFn } = fakeFetch();
		const p = await provenance(fetchFn);
		expect(p.map((x) => x.source_id)).toContain('ons-census21-ts037');
	});
});

describe('getIndicator', () => {
	it('decodes [numerator, denominator, value] and keeps a real 0 as 0', async () => {
		const { fetchFn } = fakeFetch();
		const data = await getIndicator('census21_bad_health', 'lsoa', fetchFn);
		expect(data.values.E01000001).toEqual({ numerator: 12, denominator: 1473, value: 0.008147 });
		expect(data.values.E01000002).toEqual({ numerator: 0, denominator: 1384, value: 0 });
		expect(areaStatus(data, 'E01000002')).toBe('available');
		expect(data.meta).toMatchObject({ level: 'lsoa', basis: 'published', derived: false });
		expect(data.meta.provenance).toMatchObject({ source_id: 'ons-census21-ts037', resolution: 'LSOA 2021', method: 'Source method.' });
	});

	it('keeps suppressed and missing values null and distinct from zero and from absent areas', async () => {
		const { fetchFn } = fakeFetch();
		const data = await getIndicator('dwp_cilif_rel_bhc', 'ward', fetchFn);
		expect(data.values.E05009291).toBeNull();
		expect(areaStatus(data, 'E05009291')).toBe('suppressed');
		// "[x]": count kept, rate not available
		expect(data.values.E05009288).toEqual({ numerator: 5, denominator: null, value: null });
		expect(areaStatus(data, 'E05009288')).toBe('missing');
		expect(data.values.E05009301?.value).toBe(0);
		expect(areaStatus(data, 'E05009301')).toBe('available');
		expect(areaStatus(data, 'E05000000')).toBe('absent');
		expect(data.meta.suppressed).toEqual(['E05009291']);
		expect(data.meta.flags.E05009288).toBe('[x]');
		expect(data.meta.flag_meanings['[low]']).toBe('nil or negligible');
		expect(data.meta.provenance.resolution).toBe('Electoral ward May 2024 (WD24)');
	});

	it('marks a derived borough summary and states its method in the provenance', async () => {
		const { fetchFn } = fakeFetch();
		const data = await getIndicator('census21_bad_health', 'borough', fetchFn);
		expect(data.meta.derived).toBe(true);
		expect(data.meta.basis).toBe('derived');
		expect(data.meta.method).toMatch(/sum of LSOA numerators/i);
		expect(data.meta.provenance.resolution).toBe('borough (derived from LSOA 2021 counts)');
		expect(data.meta.provenance.method).toMatch(/^Sum of LSOA numerators.*Source method\.$/);
		const v = data.values.E09000001!;
		expect(v.numerator! / v.denominator!).toBeCloseTo(v.value!, 6);
	});

	it('uses the level area vintage as resolution for a published borough level', async () => {
		const { fetchFn } = fakeFetch();
		const data = await getIndicator('dwp_cilif_rel_bhc', 'borough', fetchFn);
		expect(data.meta.derived).toBe(false);
		expect(data.meta.provenance.resolution).toBe('Local authority April 2023');
		expect(data.meta.provenance.evidence_type).toBe('modelled_estimate');
	});

	it('rejects an unknown indicator, an unpublished level and a missing provenance source', async () => {
		const { fetchFn } = fakeFetch();
		await expect(getIndicator('unknown', 'lsoa', fetchFn)).rejects.toThrow(/Unknown indicator/);
		await expect(getIndicator('imd25_imd_rank', 'borough', fetchFn)).rejects.toThrow(/available: lsoa/);
		await expect(getIndicator('imd25_imd_rank', 'lsoa', fetchFn)).rejects.toThrow(/No provenance/);
	});

	it('caches loaded files and does not cache failures', async () => {
		const { fetchFn, calls } = fakeFetch();
		await Promise.all([
			getIndicator('census21_bad_health', 'lsoa', fetchFn),
			getIndicator('census21_bad_health', 'lsoa', fetchFn)
		]);
		await getIndicator('census21_bad_health', 'borough', fetchFn);
		expect(calls.filter((u) => u.endsWith('/registry.json'))).toHaveLength(1);
		expect(calls.filter((u) => u.endsWith('/census21_bad_health.lsoa.json'))).toHaveLength(1);
		expect(calls.every((u) => u.startsWith('/place/data/indicators/'))).toBe(true);

		clearIndicatorCache();
		const failing = fakeFetch(Object.fromEntries(Object.entries(FIXTURE).filter(([k]) => k !== 'registry.json')));
		await expect(listIndicators(failing.fetchFn)).rejects.toThrow(/HTTP 404/);
		const ok = fakeFetch();
		expect(await listIndicators(ok.fetchFn)).toHaveLength(3);
	});

	it('uses the global fetch when no fetchFn is given', async () => {
		const { fetchFn } = fakeFetch();
		vi.stubGlobal('fetch', fetchFn);
		expect(await availableLevels('census21_bad_health')).toEqual(['lsoa', 'borough']);
	});
});

describe('areas and language detail', () => {
	it('decodes area names and parent boroughs', async () => {
		const { fetchFn } = fakeFetch();
		const wards = await listAreas('ward', fetchFn);
		expect(wards.E05009288).toEqual({ name: 'Aldersgate', borough_code: 'E09000001' });
		await expect(listAreas('msoa', fetchFn)).rejects.toThrow(/HTTP 404/);
	});

	it('computes language shares from counts, keeping 0 and null apart', async () => {
		const { fetchFn } = fakeFetch();
		const detail = await getMainLanguageDetail(fetchFn);
		expect(detail.categories[0]).toEqual({
			code: 'african_language',
			label: 'African language',
			group: 'African language',
			is_group_subtotal: true
		});
		const city = detail.values.E09000001;
		expect(city.african_language.value).toBeCloseTo(23 / 8450, 9);
		expect(city.african_language_somali).toEqual({ numerator: 0, denominator: 8450, value: 0 });
		expect(city.arabic).toEqual({ numerator: null, denominator: 8450, value: null });
		// no denominator -> no share, counts kept
		expect(detail.values.E09000002.arabic).toEqual({ numerator: 1, denominator: null, value: null });
		expect(detail.provenance.source_id).toBe('ons-census21-ts024');
	});
});
