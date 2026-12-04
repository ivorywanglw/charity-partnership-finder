/**
 * Test-only fixture: a tiny fake `fetch` serving files in the same shape as
 * static/place/data/indicators/* and static/place/data/charities/*. Never the real files.
 */
import { LONDON_BOROUGHS } from '#lib/place/boroughs.js';
import { CHARITIES_DATA_BASE } from '#lib/place/real/charities.js';
import { INDICATORS_BASE } from '#lib/place/real/indicators.js';

export const CITY = 'E09000001';
export const BARKING = 'E09000002';
export const CAMDEN = 'E09000007';
export const HACKNEY = 'E09000012';
export const WESTMINSTER = 'E09000033';

const prov = (
	source_id: string,
	evidence_type: string,
	publisher = `Publisher of ${source_id}`
) => ({
	source_id,
	title: `Title of ${source_id}`,
	publisher,
	source_url: `https://example.org/${source_id}`,
	licence: 'OGL-UK-3.0',
	attribution:
		'Contains public sector information licensed under the Open Government Licence v3.0.',
	retrieved_at: '2026-12-04',
	as_of: '2026-12-04',
	resolution: 'borough',
	method: `Method of ${source_id}.`,
	evidence_type
});

const level = (
	id: string,
	lvl: string,
	basis: string,
	source_id: string,
	extra: Record<string, unknown> = {}
) => ({
	level: lvl,
	basis,
	file: `${id}.${lvl}.json`,
	source_id,
	area_count: 33,
	area_vintage: lvl === 'borough' ? 'Local authority' : `${lvl.toUpperCase()} 2021`,
	...extra
});

const meta = (m: {
	id: string;
	label: string;
	unit: string;
	value_type: string;
	multiplier?: number | null;
	native_resolution: string;
	higher_is_worse: boolean | null;
	theme: string;
	featured: boolean;
	source_id: string;
	numerator_label?: string;
	denominator_label?: string;
	levels: unknown[];
}) => ({
	evidence_type: 'survey_estimate',
	period: '2021-03-21',
	related: [],
	multiplier: null,
	...m
});

const REGISTRY = {
	version: 1,
	themes: [
		{ id: 'population_age', label: 'Population and age' },
		{ id: 'health_disability_care', label: 'Health, disability and care' },
		{ id: 'housing_homelessness', label: 'Housing and homelessness' },
		{ id: 'deprivation_index', label: 'Deprivation (IMD 2025, composite index)' }
	],
	indicators: [
		meta({
			id: 'c21_age_65plus',
			label: 'Residents aged 65 and over (share of residents)',
			unit: 'proportion (0-1)',
			value_type: 'proportion',
			multiplier: 1,
			native_resolution: 'msoa',
			higher_is_worse: null,
			theme: 'population_age',
			featured: false,
			source_id: 'ons-census21-ts007',
			numerator_label: 'Usual residents aged 65+',
			denominator_label: 'All usual residents',
			levels: [
				level('c21_age_65plus', 'msoa', 'published', 'ons-census21-ts007'),
				level('c21_age_65plus', 'borough', 'published', 'ons-census21-ts007')
			]
		}),
		meta({
			id: 'c21_pop_usual_residents',
			label: 'Usual resident population',
			unit: 'people',
			value_type: 'count',
			native_resolution: 'msoa',
			higher_is_worse: null,
			theme: 'population_age',
			featured: false,
			source_id: 'ons-census21-ts007',
			numerator_label: 'All usual residents',
			levels: [
				level('c21_pop_usual_residents', 'msoa', 'published', 'ons-census21-ts007'),
				level('c21_pop_usual_residents', 'borough', 'published', 'ons-census21-ts007', {
					method: 'Official local-authority figure.'
				})
			]
		}),
		meta({
			id: 'census21_bad_health',
			label: 'Residents in bad or very bad health',
			unit: 'proportion (0-1)',
			value_type: 'proportion',
			multiplier: 1,
			native_resolution: 'lsoa',
			higher_is_worse: true,
			theme: 'health_disability_care',
			featured: true,
			source_id: 'ons-census21-ts037',
			numerator_label: 'Usual residents reporting bad or very bad general health',
			denominator_label: 'All usual residents',
			levels: [
				level('census21_bad_health', 'lsoa', 'published', 'ons-census21-ts037'),
				level('census21_bad_health', 'borough', 'derived', 'ons-census21-ts037', {
					method: 'Derived for this tool: sum of LSOA numerators / sum of LSOA denominators.',
					derived_from: 'lsoa'
				})
			]
		}),
		meta({
			id: 'imd25_imd_avg_score',
			label: 'Index of Multiple Deprivation: average score',
			unit: 'domain score, population-weighted average of LSOA scores',
			value_type: 'score',
			native_resolution: 'borough',
			higher_is_worse: true,
			theme: 'deprivation_index',
			featured: true,
			source_id: 'mhclg-iod2025-lad',
			levels: [
				level('imd25_imd_avg_score', 'borough', 'published', 'mhclg-iod2025-lad', {
					staged_id: 'imd25_imd_avg_score_la'
				})
			]
		}),
		meta({
			id: 'imd25_imd_decile',
			label: 'IoD2025 Index of Multiple Deprivation: decile',
			unit: 'decile',
			value_type: 'decile',
			native_resolution: 'lsoa',
			higher_is_worse: false,
			theme: 'deprivation_index',
			featured: true,
			source_id: 'mhclg-iod2025-lsoa',
			levels: [level('imd25_imd_decile', 'lsoa', 'published', 'mhclg-iod2025-lsoa')]
		}),
		meta({
			id: 'imd25_imd_rank_avg_score',
			label: 'Index of Multiple Deprivation: rank of average score',
			unit: 'rank',
			value_type: 'rank',
			native_resolution: 'borough',
			higher_is_worse: false,
			theme: 'deprivation_index',
			featured: true,
			source_id: 'mhclg-iod2025-lad',
			levels: [level('imd25_imd_rank_avg_score', 'borough', 'published', 'mhclg-iod2025-lad')]
		}),
		meta({
			id: 'imd25_imd_score',
			label: 'IoD2025 Index of Multiple Deprivation: score',
			unit: 'index score',
			value_type: 'score',
			native_resolution: 'lsoa',
			higher_is_worse: true,
			theme: 'deprivation_index',
			featured: true,
			source_id: 'mhclg-iod2025-lsoa',
			levels: [
				level('imd25_imd_score', 'lsoa', 'published', 'mhclg-iod2025-lsoa'),
				level('imd25_imd_score', 'borough', 'official_summary', 'mhclg-iod2025-lad', {
					staged_id: 'imd25_imd_avg_score_la',
					label: 'Index of Multiple Deprivation: average score'
				})
			]
		}),
		meta({
			id: 'mhclg_ta_bnb_children_over_6wk',
			label: 'Households with children in B&B for more than 6 weeks (snapshot)',
			unit: 'households',
			value_type: 'count',
			native_resolution: 'borough',
			higher_is_worse: true,
			theme: 'housing_homelessness',
			featured: true,
			source_id: 'mhclg-homelessness-2026q2',
			levels: [
				level('mhclg_ta_bnb_children_over_6wk', 'borough', 'published', 'mhclg-homelessness-2026q2')
			]
		})
	]
};

const codes = LONDON_BOROUGHS.map((b) => b.code);
const n = (code: string) => Number(code.slice(-2));

/** Westminster is absent from the bad-health file; Barking's population is missing. */
const POPULATION = Object.fromEntries(
	codes.map((c) => {
		if (c === BARKING) return [c, null];
		const pop = c === CITY ? 8000 : 100000 + n(c) * 5000;
		return [c, [pop, null, pop]];
	})
);

const BAD_HEALTH = Object.fromEntries(
	codes
		.filter((c) => c !== WESTMINSTER)
		.map((c) => {
			const den = c === CITY ? 8000 : 100000 + n(c) * 5000;
			const num = Math.round(den * (0.02 + n(c) / 1000));
			return [c, [num, den, num / den]];
		})
);

const IMD_AVG_SCORE = Object.fromEntries(codes.map((c) => [c, [null, null, 10 + n(c)]]));

/** Camden is suppressed ([c]); Hackney is a real zero. */
const BNB = Object.fromEntries(
	codes.map((c) => [
		c,
		c === CAMDEN ? [null, null, null] : [c === HACKNEY ? 0 : n(c), null, c === HACKNEY ? 0 : n(c)]
	])
);

const levelFile = (
	id: string,
	values: Record<string, unknown>,
	extra: Record<string, unknown> = {}
) => ({
	id,
	level: 'borough',
	basis: 'published',
	columns: ['numerator', 'denominator', 'value'],
	values,
	suppressed: [],
	flags: {},
	flag_meanings: {},
	...extra
});

/** Health: every borough except Westminster (no row: count unknown); Hackney a real zero. */
const provisionRows = codes.flatMap((c) =>
	[
		['ED', c === CITY ? 300 : 20 + n(c)],
		...(c === WESTMINSTER ? [] : [['HE', c === HACKNEY ? 0 : c === CITY ? 120 : 10 + n(c)]])
	].map(([cat, local]) => [c, cat, local, (local as number) + 900])
);

export const FILES: Record<string, unknown> = {
	[`${INDICATORS_BASE}/registry.json`]: REGISTRY,
	[`${INDICATORS_BASE}/provenance.json`]: [
		prov('ons-census21-ts007', 'survey_estimate', 'Office for National Statistics (via Nomis)'),
		prov('ons-census21-ts037', 'survey_estimate', 'Office for National Statistics (via Nomis)'),
		prov(
			'mhclg-iod2025-lad',
			'composite_index',
			'Ministry of Housing, Communities and Local Government'
		),
		prov(
			'mhclg-iod2025-lsoa',
			'composite_index',
			'Ministry of Housing, Communities and Local Government'
		),
		prov(
			'mhclg-homelessness-2026q2',
			'administrative_count',
			'Ministry of Housing, Communities and Local Government'
		)
	],
	[`${INDICATORS_BASE}/c21_pop_usual_residents.borough.json`]: levelFile(
		'c21_pop_usual_residents',
		POPULATION
	),
	[`${INDICATORS_BASE}/c21_age_65plus.borough.json`]: levelFile(
		'c21_age_65plus',
		Object.fromEntries(codes.map((c) => [c, [n(c) * 100, 10000, n(c) / 100]]))
	),
	[`${INDICATORS_BASE}/census21_bad_health.borough.json`]: levelFile(
		'census21_bad_health',
		BAD_HEALTH,
		{
			basis: 'derived'
		}
	),
	[`${INDICATORS_BASE}/imd25_imd_avg_score.borough.json`]: levelFile(
		'imd25_imd_avg_score',
		IMD_AVG_SCORE
	),
	[`${INDICATORS_BASE}/mhclg_ta_bnb_children_over_6wk.borough.json`]: levelFile(
		'mhclg_ta_bnb_children_over_6wk',
		BNB,
		{
			suppressed: [CAMDEN],
			flags: { [CAMDEN]: '[c]' },
			flag_meanings: { '[c]': 'Fewer than 5 households' }
		}
	),
	[`${CHARITIES_DATA_BASE}/provision.json`]: {
		as_of: '2026-12-04',
		columns: ['borough', 'category', 'local', 'all'],
		rows: provisionRows,
		totals: {
			columns: ['borough', 'local_total', 'all_total', 'local_untagged', 'all_untagged'],
			rows: codes.map((c) => [c, 400 + n(c), 20000 + n(c), 10, 1000])
		},
		categories: {
			columns: ['code', 'name', 'charities'],
			rows: [
				['ED', 'Education', 15895],
				['HE', 'Health', 5970]
			]
		}
	},
	[`${CHARITIES_DATA_BASE}/provenance.json`]: [
		prov(
			'ccew-register-2026-12-04',
			'directory_listing',
			'Charity Commission for England and Wales'
		),
		prov(
			'ccew-registered-address-postcodes-io-2026-12-04',
			'registered_address',
			'Charity Commission; postcodes.io'
		),
		prov('ukcat-ab48ff3a', 'modelled_estimate', 'UK Charity Activity Tags project'),
		prov(
			'place-charities-provision-2026-12-04',
			'administrative_count',
			'Derived from the Charity Commission for England and Wales register and UK-CAT'
		)
	]
};

/** Fake fetch over FILES; records every URL requested. Unknown URLs are 404. */
export function fakeFetch(files: Record<string, unknown> = FILES) {
	const urls: string[] = [];
	const fetchFn = (async (input: RequestInfo | URL) => {
		const url = String(input);
		urls.push(url);
		if (!(url in files)) return new Response('not found', { status: 404 });
		return new Response(JSON.stringify(files[url]), {
			status: 200,
			headers: { 'content-type': 'application/json' }
		});
	}) as typeof fetch;
	return { fetchFn, urls };
}
