/**
 * Tiny stand-ins for the static indicator and geography files, served by a fake `fetch`, so the
 * Explain tests never read the real exports. Shapes match `real/indicators.ts` and `real/geo.ts`.
 */
import { LONDON_BOROUGHS } from '../../boroughs.js';
import type { Provenance } from '../../types.js';

type Triple = [number | null, number | null, number | null] | null;

const source = (source_id: string, publisher: string, resolution: string): Provenance => ({
	source_id,
	title: `${publisher} test table`,
	publisher,
	source_url: `https://example.org/${source_id}`,
	licence: 'OGL-UK-3.0',
	attribution: `Source: ${publisher}`,
	retrieved_at: '2026-12-04',
	as_of: '2026-01-01',
	resolution,
	evidence_type: 'administrative_count'
});

const level = (lvl: string, file: string, source_id: string, area_vintage: string, basis = 'published') => ({
	level: lvl,
	basis,
	file,
	source_id,
	area_count: 1,
	area_vintage
});

const indicator = (id: string, extra: Record<string, unknown>) => ({
	id,
	label: id,
	unit: 'proportion (0-1)',
	value_type: 'proportion',
	multiplier: 1,
	evidence_type: 'survey_estimate',
	higher_is_worse: true,
	theme: 'test',
	featured: true,
	period: '2021-03-21',
	related: [],
	...extra
});

const REGISTRY = {
	version: 1,
	themes: [],
	language_detail: {},
	indicators: [
		indicator('census21_age_65_plus', {
			label: 'Residents aged 65 and over',
			native_resolution: 'lsoa',
			period_note: 'Census Day 2021',
			source_id: 'ons-census21-ts007a',
			levels: [
				level('lsoa', 'census21_age_65_plus.lsoa.json', 'ons-census21-ts007a', 'LSOA 2021'),
				level('borough', 'census21_age_65_plus.borough.json', 'ons-census21-ts007a', 'LAD 2021', 'derived')
			]
		}),
		indicator('dwp_cilif_rel_bhc', {
			label: 'Children (under 16) in relative low income families, before housing costs',
			native_resolution: 'ward',
			period: 'FYE 2025',
			source_id: 'dwp-cilif-fye2025',
			levels: [
				level('ward', 'dwp_cilif_rel_bhc.ward.json', 'dwp-cilif-fye2025', 'Electoral ward May 2024'),
				level('borough', 'dwp_cilif_rel_bhc.borough.json', 'dwp-cilif-fye2025', 'Local authority April 2023')
			]
		}),
		indicator('mhclg_ta_households', {
			label: 'Households in temporary accommodation (snapshot)',
			unit: 'per 1,000 households',
			value_type: 'rate_per_1000',
			multiplier: 1000,
			native_resolution: 'borough',
			period: 'Snapshot at 2026-06-30 (provisional)',
			source_id: 'mhclg-homelessness-2026q2',
			levels: [level('borough', 'mhclg_ta_households.borough.json', 'mhclg-homelessness-2026q2', 'Local housing authority')]
		})
	]
};

const PROVENANCE = [
	source('ons-census21-ts007a', 'Office for National Statistics', 'LSOA 2021'),
	source('dwp-cilif-fye2025', 'Department for Work and Pensions', 'Electoral ward'),
	source('mhclg-homelessness-2026q2', 'Ministry of Housing, Communities and Local Government', 'Local authority')
];

const byBorough = (fn: (i: number, code: string) => Triple) =>
	Object.fromEntries(LONDON_BOROUGHS.map((b, i) => [b.code, fn(i, b.code)]));

const levelFile = (values: Record<string, Triple>, suppressed: string[] = []) => ({
	values,
	suppressed,
	flags: Object.fromEntries(suppressed.map((c) => [c, '[c]'])),
	flag_meanings: suppressed.length ? { '[c]': 'suppressed' } : {}
});

export const TOWER_HAMLETS = 'E09000030';

const FILES: Record<string, unknown> = {
	'/place/data/indicators/registry.json': REGISTRY,
	'/place/data/indicators/provenance.json': PROVENANCE,
	// Borough i: 100 + i of 1,000. London: 3,828 of 33,000.
	'/place/data/indicators/census21_age_65_plus.borough.json': levelFile(
		byBorough((i) => [100 + i, 1000, (100 + i) / 1000])
	),
	'/place/data/indicators/census21_age_65_plus.lsoa.json': levelFile(
		{ E01000001: [30, 200, 0.15], E01000002: null, E01000003: [0, 150, 0] },
		['E01000002']
	),
	// City of London has no denominator, so there is no London figure.
	'/place/data/indicators/dwp_cilif_rel_bhc.borough.json': levelFile(
		byBorough((i) => (i === 0 ? [50, null, 0.2] : [50, 500, 0.1]))
	),
	'/place/data/indicators/dwp_cilif_rel_bhc.ward.json': levelFile({ E05000001: [40, 400, 0.1] }),
	// Borough i: i + 1 of 1,000 households (per 1,000). London: 561 of 33,000.
	'/place/data/indicators/mhclg_ta_households.borough.json': levelFile(
		byBorough((i) => [i + 1, 1000, i + 1])
	),
	'/place/data/geo/lookups.json': {
		region: { code: 'E12000007', name: 'London' },
		borough: { columns: ['code', 'name'], rows: [[TOWER_HAMLETS, 'Tower Hamlets']] },
		msoa: { columns: ['code', 'name', 'borough_code'], rows: [['E02000001', 'Tower Hamlets 001', TOWER_HAMLETS]] },
		ward: {
			columns: ['code', 'name', 'borough_code', 'n_lsoa_best_fit'],
			rows: [
				['E05000001', 'Spitalfields', TOWER_HAMLETS, 3],
				['E05000002', 'New Ward', TOWER_HAMLETS, null]
			]
		},
		lsoa: {
			columns: ['code', 'name', 'msoa_code', 'ward_code', 'borough_code'],
			rows: [
				['E01000001', 'Tower Hamlets 001A', 'E02000001', 'E05000001', TOWER_HAMLETS],
				['E01000002', 'Tower Hamlets 001B', 'E02000001', 'E05000001', TOWER_HAMLETS],
				['E01000003', 'Tower Hamlets 001C', 'E02000001', 'E05000001', TOWER_HAMLETS]
			]
		}
	}
};

/** A fake `fetch` over FILES that records every URL it was asked for. */
export function fakeFetch(): { fetchFn: typeof fetch; urls: string[] } {
	const urls: string[] = [];
	const fetchFn = (async (input: RequestInfo | URL) => {
		const url = String(input);
		urls.push(url);
		const body = FILES[url];
		return body === undefined ? new Response('not found', { status: 404 }) : new Response(JSON.stringify(body));
	}) as typeof fetch;
	return { fetchFn, urls };
}
