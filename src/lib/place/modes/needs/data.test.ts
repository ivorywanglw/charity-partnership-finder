import { beforeEach, describe, expect, it } from 'vitest';
import { clearCharitiesCache } from '#lib/place/real/charities.js';
import { clearIndicatorCache } from '#lib/place/real/indicators.js';
import { clearServicesCache } from '#lib/place/real/services.js';
import {
	OPEN_SESSIONS_CATEGORIES,
	getAreaParent,
	getIndicatorValues,
	getProvisionCounts,
	listIndicators,
	listProvisionActivities,
	listThemes,
	suggestedActivity,
	suggestionReason
} from './data.js';
import { aggregateRate } from './format.js';

// A tiny fixture in the shape of static/place/data/*. Never the real files.
const prov = (source_id: string, extra: Record<string, unknown> = {}) => ({
	source_id,
	title: `Title of ${source_id}`,
	publisher: `Publisher of ${source_id}`,
	source_url: `https://example.org/${source_id}`,
	licence: 'OGL-UK-3.0',
	attribution: 'Attribution.',
	retrieved_at: '2026-12-04',
	as_of: '2026-12-04',
	resolution: 'varies',
	evidence_type: 'survey_estimate',
	...extra
});

const level = (
	lvl: string,
	file: string,
	source_id: string,
	basis = 'published',
	extra: Record<string, unknown> = {}
) => ({
	level: lvl,
	basis,
	file,
	source_id,
	area_count: 2,
	area_vintage: `${lvl} vintage`,
	...extra
});

const INDICATORS = '/place/data/indicators';
const CHARITIES = '/place/data/charities';
const SERVICES = '/place/data/services';

const FILES: Record<string, unknown> = {
	[`${INDICATORS}/registry.json`]: {
		version: 1,
		themes: [
			{ id: 'population_age', label: 'Population and age' },
			{ id: 'income_poverty', label: 'Income and poverty' },
			{ id: 'housing_homelessness', label: 'Housing and homelessness' },
			{ id: 'deprivation_index', label: 'Deprivation (IMD 2025, composite index)' }
		],
		language_detail: {},
		indicators: [
			{
				id: 'census21_age_65_plus',
				label: 'Residents aged 65 and over',
				unit: 'proportion (0-1)',
				value_type: 'proportion',
				multiplier: 1,
				native_resolution: 'lsoa',
				evidence_type: 'survey_estimate',
				higher_is_worse: true,
				theme: 'population_age',
				featured: true,
				period: '2021-03-21',
				source_id: 'ons-census21-ts007a',
				denominator_label: 'All usual residents',
				numerator_label: 'Usual residents aged 65+',
				caveats: 'Census counts are perturbed.',
				related: [],
				levels: [
					level('lsoa', 'age65.lsoa.json', 'ons-census21-ts007a'),
					level('borough', 'age65.borough.json', 'ons-census21-ts007a', 'derived', {
						method: 'Sum of LSOA numerators / sum of LSOA denominators.'
					})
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
				source_id: 'dwp-cilif',
				denominator_label: 'Children aged 0-15, ONS mid-2024 estimate (implied: numerator / rate)',
				related: [],
				levels: [level('ward', 'cilif.ward.json', 'dwp-cilif')]
			},
			{
				id: 'mhclg_ta_households',
				label: 'Households in temporary accommodation (snapshot)',
				unit: 'per 1,000 households',
				value_type: 'rate_per_1000',
				multiplier: 1000,
				native_resolution: 'borough',
				evidence_type: 'administrative_count',
				higher_is_worse: true,
				theme: 'housing_homelessness',
				featured: false,
				period: 'Snapshot at 2026-06-30',
				source_id: 'mhclg-homelessness',
				denominator_label: 'Households in area (MHCLG estimate)',
				related: [],
				levels: [level('borough', 'ta.borough.json', 'mhclg-homelessness')]
			},
			{
				id: 'imd25_imd_rank',
				label: 'IoD2025 Index of Multiple Deprivation: rank',
				unit: 'rank of 33,755 English LSOAs (1 = most deprived)',
				value_type: 'rank',
				multiplier: null,
				native_resolution: 'lsoa',
				evidence_type: 'composite_index',
				higher_is_worse: false,
				theme: 'deprivation_index',
				featured: false,
				period: '2025',
				source_id: 'mhclg-iod2025-lsoa',
				related: [],
				levels: [level('lsoa', 'imd_rank.lsoa.json', 'mhclg-iod2025-lsoa')]
			}
		]
	},
	[`${INDICATORS}/provenance.json`]: [
		prov('ons-census21-ts007a', { title: 'Census 2021 TS007A: Age by five-year age bands' }),
		prov('dwp-cilif', { evidence_type: 'modelled_estimate' }),
		prov('mhclg-homelessness', { evidence_type: 'administrative_count' }),
		prov('mhclg-iod2025-lsoa', { evidence_type: 'composite_index' })
	],
	[`${INDICATORS}/age65.lsoa.json`]: {
		id: 'census21_age_65_plus',
		level: 'lsoa',
		basis: 'published',
		values: { E01000001: [150, 1500, 0.1], E01000002: [null, null, null] },
		suppressed: [],
		flags: {},
		flag_meanings: {}
	},
	[`${INDICATORS}/age65.borough.json`]: {
		id: 'census21_age_65_plus',
		level: 'borough',
		basis: 'derived',
		values: { E09000001: [150, 1500, 0.1], E09000002: [0, 2000, 0] },
		suppressed: [],
		flags: {},
		flag_meanings: {}
	},
	[`${INDICATORS}/cilif.ward.json`]: {
		id: 'dwp_cilif_rel_bhc',
		level: 'ward',
		basis: 'published',
		values: { E05000001: [5, null, null], E05000002: null, E05000003: [40, 200, 0.2] },
		suppressed: ['E05000002'],
		flags: { E05000001: '[x]', E05000002: '[low]' },
		flag_meanings: {
			'[x]': 'not available / missing data',
			'[low]': 'nil or negligible (DWP disclosure control)'
		}
	},
	[`${INDICATORS}/ta.borough.json`]: {
		id: 'mhclg_ta_households',
		level: 'borough',
		basis: 'published',
		values: { E09000001: [40, 7375, 5.423729], E09000002: [1031, 76836, 13.41819] },
		suppressed: [],
		flags: {},
		flag_meanings: {}
	},
	[`${INDICATORS}/imd_rank.lsoa.json`]: {
		id: 'imd25_imd_rank',
		level: 'lsoa',
		basis: 'published',
		values: { E01000001: [null, null, 26525], E01000002: [null, null, 1] },
		suppressed: [],
		flags: {},
		flag_meanings: {}
	},
	[`${INDICATORS}/areas.lsoa.json`]: {
		level: 'lsoa',
		rows: {
			E01000001: ['City of London 001A', 'E09000001'],
			E01000002: ['City of London 001B', 'E09000001'],
			E01000003: ['Barking and Dagenham 001A', 'E09000002']
		}
	},
	[`${INDICATORS}/areas.ward.json`]: {
		level: 'ward',
		rows: {
			E05000001: ['Aldersgate', 'E09000001'],
			E05000002: ['Billingsgate', 'E09000001'],
			E05000003: ['Abbey', 'E09000002']
		}
	},
	[`${INDICATORS}/areas.borough.json`]: {
		level: 'borough',
		rows: {
			E09000001: ['City of London', 'E09000001'],
			E09000002: ['Barking and Dagenham', 'E09000002']
		}
	},
	[`${CHARITIES}/provision.json`]: {
		as_of: '2026-12-04',
		columns: ['borough', 'category', 'local', 'all'],
		rows: [
			['E09000001', 'HE', 12, 400],
			['E09000002', 'HE', 30, 420],
			['E09000001', 'HO', 0, 90]
		],
		totals: {
			columns: ['borough', 'local_total', 'all_total', 'local_untagged', 'all_untagged'],
			rows: [
				['E09000001', 783, 20122, 32, 1178],
				['E09000002', 489, 19828, 8, 1154]
			]
		},
		categories: {
			columns: ['code', 'name', 'charities'],
			rows: [
				['HE', 'Health', 5970],
				['HO', 'Housing', 2396],
				['LE', 'Leisure', 3101]
			]
		}
	},
	[`${CHARITIES}/provenance.json`]: [
		prov('ccew-register-2026-12-04', { evidence_type: 'directory_listing' }),
		prov('ccew-registered-address-postcodes-io-2026-12-04', {
			evidence_type: 'registered_address'
		}),
		prov('ukcat-ab48ff3a', { evidence_type: 'modelled_estimate' }),
		prov('ccew-shared-trustees-by-id-2026-12-04', { evidence_type: 'administrative_count' }),
		prov('place-charities-provision-2026-12-04', { evidence_type: 'administrative_count' })
	],
	[`${SERVICES}/services.json`]: {
		schema: 'place-services/1',
		retrieved_at: '2026-12-04',
		caveats: ['Open Sessions lists physical activity sessions.'],
		columns: [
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
		],
		rows: [
			['s1', 'Parkrun', null, null, 51.54, 0.13, 'E09000002', ['activity:running'], null, null],
			[
				's2',
				'Walking football',
				null,
				null,
				51.55,
				0.14,
				'E09000002',
				['activity:football'],
				null,
				null
			],
			['s3', 'Yoga', null, null, 51.6, -0.2, 'E09000003', ['activity:yoga'], null, null],
			['s4', 'Somewhere', null, null, null, null, null, [], null, null]
		]
	},
	[`${SERVICES}/provenance.json`]: [
		prov('opensessions-oruk', { evidence_type: 'directory_listing' }),
		prov('ons-lad-2021-bgc', { evidence_type: 'reference_geography' })
	]
};

function fakeFetch(files: Record<string, unknown> = FILES) {
	const calls: string[] = [];
	const fn = (async (input: RequestInfo | URL) => {
		const url = String(input);
		calls.push(url);
		if (!(url in files)) return new Response('Not found', { status: 404 });
		return new Response(JSON.stringify(files[url]), {
			status: 200,
			headers: { 'content-type': 'application/json' }
		});
	}) as typeof fetch;
	return { fn, calls };
}

beforeEach(() => {
	clearIndicatorCache();
	clearCharitiesCache();
	clearServicesCache();
});

describe('listIndicators', () => {
	it('returns the real registry grouped in theme order, with units, levels and sources', async () => {
		const { fn } = fakeFetch();
		const list = await listIndicators(fn);
		expect(list.map((i) => i.id)).toEqual([
			'census21_age_65_plus',
			'dwp_cilif_rel_bhc',
			'mhclg_ta_households',
			'imd25_imd_rank'
		]);
		const [age, cilif, ta, imd] = list;
		expect(age).toMatchObject({
			theme_label: 'Population and age',
			unit: 'percent',
			denominator_noun: 'usual residents',
			native_resolution: 'lsoa',
			levels: ['lsoa', 'borough'],
			borough_basis: 'derived',
			source_name: 'Census 2021 TS007A: Age by five-year age bands',
			description: 'Census counts are perturbed.',
			featured: true
		});
		expect(cilif).toMatchObject({
			levels: ['ward'],
			borough_basis: null,
			denominator_noun: 'children aged 0-15'
		});
		expect(ta).toMatchObject({ unit: 'per_1000', multiplier: 1000, levels: ['borough'] });
		expect(imd).toMatchObject({
			unit: 'rank',
			evidence_type: 'composite_index',
			higher_is_worse: false,
			denominator_label: null,
			denominator_noun: null
		});
		expect(await listThemes(fn)).toHaveLength(4);
	});

	it('suggests a UK-CAT category from visible rules, then the theme', () => {
		expect(suggestedActivity('census21_unpaid_care_20h_plus', 'health_disability_care')).toBe('SC');
		expect(suggestedActivity('census21_no_qualifications', 'work_skills')).toBe('ED');
		expect(suggestedActivity('mhclg_ta_households', 'housing_homelessness')).toBe('HO');
		expect(suggestedActivity('anything', 'unknown_theme')).toBe('SW');
		expect(
			suggestionReason({
				id: 'mhclg_ta_households',
				theme: 'housing_homelessness',
				theme_label: 'Housing and homelessness'
			})
		).toBe('the indicator is in the “Housing and homelessness” theme');
	});
});

describe('getIndicatorValues', () => {
	it('gives every area at the native level, with parent borough, keeping No data apart from 0', async () => {
		const { fn } = fakeFetch();
		const v = await getIndicatorValues('census21_age_65_plus', 'lsoa', fn);
		expect(v.level).toBe('lsoa');
		expect(v.rows).toEqual([
			{
				code: 'E01000001',
				name: 'City of London 001A',
				parent_code: 'E09000001',
				numerator: 150,
				denominator: 1500,
				value: 0.1,
				status: 'available'
			},
			{
				code: 'E01000002',
				name: 'City of London 001B',
				parent_code: 'E09000001',
				numerator: null,
				denominator: null,
				value: null,
				status: 'missing'
			},
			{
				code: 'E01000003',
				name: 'Barking and Dagenham 001A',
				parent_code: 'E09000002',
				numerator: null,
				denominator: null,
				value: null,
				status: 'absent'
			}
		]);
		expect(v.provenance.map((p) => p.source_id)).toEqual(['ons-census21-ts007a']);
		expect(v.provenance[0].evidence_type).toBe('survey_estimate');
	});

	it('gives the borough summary with its method, and pools London from numerators and denominators', async () => {
		const { fn } = fakeFetch();
		const v = await getIndicatorValues('census21_age_65_plus', 'borough', fn);
		expect(v.basis).toBe('derived');
		expect(v.method).toBe('Sum of LSOA numerators / sum of LSOA denominators.');
		expect(v.rows.find((r) => r.code === 'E09000002')).toMatchObject({
			value: 0,
			status: 'available'
		});
		expect(v.rows.every((r) => r.parent_code === undefined)).toBe(true);
		expect(aggregateRate(v.rows, v.indicator.multiplier)).toEqual({
			numerator: 150,
			denominator: 3500,
			value: 150 / 3500
		});
	});

	it('keeps rates per 1,000 as published', async () => {
		const { fn } = fakeFetch();
		const v = await getIndicatorValues('mhclg_ta_households', 'borough', fn);
		expect(v.rows[1]).toMatchObject({ numerator: 1031, denominator: 76836, value: 13.41819 });
		expect(aggregateRate(v.rows, 1000)?.value).toBeCloseTo((1071 / 84211) * 1000);
	});

	it('marks suppressed and missing ward values with the source note', async () => {
		const { fn } = fakeFetch();
		const v = await getIndicatorValues('dwp_cilif_rel_bhc', 'ward', fn);
		const [missing, suppressed, ok] = v.rows;
		expect(missing).toMatchObject({
			status: 'missing',
			value: null,
			numerator: 5,
			note: 'not available / missing data'
		});
		expect(suppressed).toMatchObject({
			status: 'suppressed',
			value: null,
			numerator: null,
			note: 'nil or negligible (DWP disclosure control)'
		});
		expect(ok).toMatchObject({ status: 'available', value: 0.2, parent_code: 'E09000002' });
	});

	it('refuses levels the source does not publish', async () => {
		const { fn } = fakeFetch();
		await expect(getIndicatorValues('imd25_imd_rank', 'borough', fn)).rejects.toThrow(
			/not published at borough/
		);
		await expect(getIndicatorValues('mhclg_ta_households', 'lsoa', fn)).rejects.toThrow();
	});

	it('finds the parent borough of a finer area', async () => {
		const { fn } = fakeFetch();
		expect(await getAreaParent('E01000003', 'lsoa', fn)).toBe('E09000002');
		expect(await getAreaParent('E09000001', 'borough', fn)).toBe('E09000001');
		expect(await getAreaParent('E01999999', 'lsoa', fn)).toBeNull();
	});
});

describe('provision', () => {
	it('lists UK-CAT categories as activities, by name', async () => {
		const { fn } = fakeFetch();
		expect(await listProvisionActivities(fn)).toEqual([
			{ id: 'HE', label: 'Health', charities: 5970 },
			{ id: 'HO', label: 'Housing', charities: 2396 },
			{ id: 'LE', label: 'Leisure', charities: 3101 }
		]);
	});

	it('counts local charities with their denominator and Open Sessions sessions where relevant', async () => {
		expect(OPEN_SESSIONS_CATEGORIES).toContain('HE');
		const { fn } = fakeFetch();
		const p = await getProvisionCounts('HE', fn);
		expect(p.rows).toHaveLength(33);
		expect(p.rows.find((r) => r.code === 'E09000001')).toEqual({
			code: 'E09000001',
			name: 'City of London',
			count: 12,
			total: 783,
			sessions: 0
		});
		expect(p.rows.find((r) => r.code === 'E09000002')).toMatchObject({
			count: 30,
			total: 489,
			sessions: 2
		});
		// No provision row for this borough: No data, not 0. Sessions are a real count from the listing.
		expect(p.rows.find((r) => r.code === 'E09000003')).toMatchObject({
			count: null,
			total: null,
			sessions: 1
		});
		expect(p.sessions_relevant).toBe(true);
		expect(p.sessions_method).toMatch(/1 session has no borough and is left out/);
		expect(p.method).toMatch(/excluded/);
		expect(p.method).toMatch(/Registered addresses are not used/);
		const ids = p.provenance.map((s) => s.source_id);
		expect(ids).toEqual([
			'ccew-register-2026-12-04',
			'ukcat-ab48ff3a',
			'place-charities-provision-2026-12-04',
			'opensessions-oruk',
			'ons-lad-2021-bgc'
		]);
	});

	it('does not load or show Open Sessions for unrelated categories, and keeps 0 apart from No data', async () => {
		const { fn, calls } = fakeFetch();
		const p = await getProvisionCounts('ho', fn);
		expect(p.activity.id).toBe('HO');
		expect(p.sessions_relevant).toBe(false);
		expect(p.sessions_method).toBeNull();
		expect(p.rows.find((r) => r.code === 'E09000001')).toMatchObject({
			count: 0,
			total: 783,
			sessions: null
		});
		expect(p.rows.find((r) => r.code === 'E09000002')?.count).toBeNull();
		expect(calls.some((c) => c.startsWith(SERVICES))).toBe(false);
	});

	it('never mentions directories that are not shown', async () => {
		const { fn } = fakeFetch();
		const p = await getProvisionCounts('LE', fn);
		expect(`${p.method} ${p.sessions_method}`).not.toMatch(/Kingston|Hounslow/);
	});

	it('rejects an unknown category', async () => {
		const { fn } = fakeFetch();
		await expect(getProvisionCounts('ZZ', fn)).rejects.toThrow(/Unknown activity/);
	});
});
