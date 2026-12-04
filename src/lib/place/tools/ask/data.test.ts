import { beforeEach, describe, expect, it } from 'vitest';
import { clearIndicatorCache } from '../../real/indicators.js';
import type { Provenance } from '../../types.js';
import { describeIndicator, describeLevels } from './data.js';

const SOURCE: Provenance = {
	source_id: 'ons-census21-ts007a',
	title: 'Census 2021 TS007A Age by five-year age bands',
	publisher: 'Office for National Statistics',
	source_url: 'https://example.org/ts007a',
	licence: 'OGL-UK-3.0',
	attribution: 'Source: Office for National Statistics',
	retrieved_at: '2026-12-04',
	as_of: '2022-11-02',
	resolution: 'LSOA 2021',
	evidence_type: 'survey_estimate'
};

const REGISTRY = {
	version: 1,
	themes: [{ id: 'population_age', label: 'Population and age' }],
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
			period_note: 'Census Day 2021',
			source_id: 'ons-census21-ts007a',
			related: [],
			levels: [
				{ level: 'lsoa', basis: 'published', file: 'x.lsoa.json', source_id: 'ons-census21-ts007a', area_count: 1, area_vintage: 'LSOA 2021' },
				{ level: 'borough', basis: 'derived', file: 'x.borough.json', source_id: 'ons-census21-ts007a', area_count: 1, area_vintage: 'LAD' }
			]
		}
	],
	language_detail: {}
};

const urls: string[] = [];
const fakeFetch = (async (input: RequestInfo | URL) => {
	const url = String(input);
	urls.push(url);
	if (url.endsWith('/registry.json')) return new Response(JSON.stringify(REGISTRY));
	if (url.endsWith('/provenance.json')) return new Response(JSON.stringify([SOURCE]));
	return new Response('not found', { status: 404 });
}) as typeof fetch;

beforeEach(() => {
	clearIndicatorCache();
	urls.length = 0;
});

describe('describeIndicator', () => {
	it('reads the registry entry and its source', async () => {
		const s = await describeIndicator('census21_age_65_plus', fakeFetch);
		expect(s).toEqual({
			id: 'census21_age_65_plus',
			label: 'Residents aged 65 and over',
			nativeLevel: 'lsoa',
			levels: ['lsoa', 'borough'],
			period: 'Census Day 2021',
			provenance: SOURCE
		});
		// Only the small registry and provenance files, never level data.
		expect(urls.every((u) => u.endsWith('/registry.json') || u.endsWith('/provenance.json'))).toBe(true);
	});

	it('returns null for an id the registry does not have', async () => {
		expect(await describeIndicator('age_65_plus', fakeFetch)).toBeNull();
	});
});

describe('describeLevels', () => {
	it('names the native resolution and any borough summary', () => {
		expect(describeLevels({ nativeLevel: 'lsoa', levels: ['lsoa', 'borough'] })).toBe(
			'Published for LSOAs (neighbourhoods), with a borough summary.'
		);
		expect(describeLevels({ nativeLevel: 'ward', levels: ['ward'] })).toBe('Published for wards.');
		expect(describeLevels({ nativeLevel: 'borough', levels: ['borough'] })).toBe('Published for boroughs.');
	});
});
