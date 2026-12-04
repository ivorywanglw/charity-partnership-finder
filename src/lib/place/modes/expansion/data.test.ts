import { beforeEach, describe, expect, it, vi } from 'vitest';
import { clearCharitiesCache } from '#lib/place/real/charities.js';
import { clearIndicatorCache, type IndicatorMeta } from '#lib/place/real/indicators.js';
import {
	DEFAULT_ACTIVITY_ID,
	DEFAULT_INDICATOR_ID,
	POPULATION_INDICATOR_ID,
	boroughBasisText,
	getExpansionData,
	groupByTheme,
	listActivities,
	listNeedIndicators,
	needIndicatorsFrom,
	uniqueProvenance,
	type ExpansionRow
} from './data.js';
import {
	NO_DATA,
	needCountsLabel,
	needStatusNote,
	needText,
	provisionShareText,
	provisionText
} from './format.js';
import { BARKING, CAMDEN, CITY, FILES, HACKNEY, WESTMINSTER, fakeFetch } from './test-fixture.js';

beforeEach(() => {
	clearIndicatorCache();
	clearCharitiesCache();
});

const rowOf = (rows: ExpansionRow[], code: string) => rows.find((r) => r.code === code)!;

describe('import', () => {
	it('does not fetch at import time', async () => {
		const spy = vi.fn();
		vi.stubGlobal('fetch', spy);
		vi.resetModules();
		await import('./data.js');
		expect(spy).not.toHaveBeenCalled();
		vi.unstubAllGlobals();
	});
});

describe('listNeedIndicators', () => {
	it('offers only borough figures, without ranks or deciles, grouped by theme then label', async () => {
		const { fetchFn } = fakeFetch();
		const list = await listNeedIndicators(fetchFn);
		expect(list.map((i) => i.id)).toEqual([
			'c21_age_65plus',
			'c21_pop_usual_residents',
			'census21_bad_health',
			'mhclg_ta_bnb_children_over_6wk',
			'imd25_imd_avg_score'
		]);
		expect(list.some((i) => i.valueType === 'rank' || i.valueType === 'decile')).toBe(false);
		expect(list.every((i) => i.higherIsWorse !== false)).toBe(true);
	});

	it('keeps one entry per borough figure, preferring the one published at borough level', async () => {
		const { fetchFn } = fakeFetch();
		const list = await listNeedIndicators(fetchFn);
		expect(
			list.filter((i) => i.label === 'Index of Multiple Deprivation: average score')
		).toHaveLength(1);
		expect(list.find((i) => i.id === 'imd25_imd_score')).toBeUndefined();

		// Same result whichever comes first in the registry.
		const registry = FILES['/place/data/indicators/registry.json'] as {
			themes: { id: string; label: string }[];
			indicators: IndicatorMeta[];
		};
		const reversed = needIndicatorsFrom([...registry.indicators].reverse(), registry.themes);
		expect(reversed.map((i) => i.id)).toEqual(list.map((i) => i.id));
	});

	it('describes the borough figure: label, basis, counts and theme', async () => {
		const { fetchFn } = fakeFetch();
		const bad = (await listNeedIndicators(fetchFn)).find((i) => i.id === 'census21_bad_health')!;
		expect(bad).toMatchObject({
			valueType: 'proportion',
			nativeResolution: 'lsoa',
			boroughBasis: 'derived',
			higherIsWorse: true,
			featured: true,
			themeLabel: 'Health, disability and care',
			numeratorLabel: 'Usual residents reporting bad or very bad general health',
			denominatorLabel: 'All usual residents'
		});
		expect(boroughBasisText(bad)).toMatch(/derived from LSOA counts/);
	});

	it('groups consecutive indicators by theme for the picker', async () => {
		const { fetchFn } = fakeFetch();
		const groups = groupByTheme(await listNeedIndicators(fetchFn));
		expect(groups.map((g) => [g.label, g.indicators.length])).toEqual([
			['Population and age', 2],
			['Health, disability and care', 1],
			['Housing and homelessness', 1],
			['Deprivation (IMD 2025, composite index)', 1]
		]);
	});
});

describe('listActivities', () => {
	it('lists UK-CAT top-level categories by name, with their codes', async () => {
		const { fetchFn } = fakeFetch();
		expect(await listActivities(fetchFn)).toEqual([
			{ id: 'ED', code: 'ED', label: 'Education', charities: 15895 },
			{ id: 'HE', code: 'HE', label: 'Health', charities: 5970 }
		]);
	});
});

describe('getExpansionData', () => {
	it('returns all 33 boroughs alphabetically, need from the borough file and provision per 10,000', async () => {
		const { fetchFn } = fakeFetch();
		const data = await getExpansionData('census21_bad_health', 'HE', fetchFn);
		expect(data.indicator.id).toBe('census21_bad_health');
		expect(data.activity.code).toBe('HE');
		expect(data.rows).toHaveLength(33);
		expect(data.rows[0].name).toBe('Barking and Dagenham');
		expect(data.rows.at(-1)?.name).toBe('Westminster');

		const city = rowOf(data.rows, CITY);
		expect(city.need).toEqual({
			numerator: 168,
			denominator: 8000,
			value: 168 / 8000,
			status: 'available'
		});
		expect(city.provision).toEqual({
			count: 120,
			localTotal: 401,
			residents: 8000,
			per10k: 150,
			source: 'declared_area',
			nationalExcluded: true
		});
	});

	it('keeps zero distinct from missing on both axes', async () => {
		const { fetchFn } = fakeFetch();
		const health = await getExpansionData('census21_bad_health', 'HE', fetchFn);
		// A real zero count is a value.
		expect(rowOf(health.rows, HACKNEY).provision).toMatchObject({ count: 0, per10k: 0 });
		// No provision row: unknown, not zero.
		expect(rowOf(health.rows, WESTMINSTER).provision).toMatchObject({ count: null, per10k: null });
		// Missing population: no rate, even though the count is known.
		expect(rowOf(health.rows, BARKING).provision).toMatchObject({
			count: 12,
			residents: null,
			per10k: null
		});
		// Not in the need file at all.
		expect(rowOf(health.rows, WESTMINSTER).need).toMatchObject({ value: null, status: 'absent' });

		const bnb = await getExpansionData('mhclg_ta_bnb_children_over_6wk', 'ED', fetchFn);
		expect(rowOf(bnb.rows, CAMDEN).need).toMatchObject({ value: null, status: 'suppressed' });
		expect(rowOf(bnb.rows, HACKNEY).need).toMatchObject({ value: 0, status: 'available' });
	});

	it('counts every borough from declared areas of operation, never from registered addresses', async () => {
		const { fetchFn, urls } = fakeFetch();
		const data = await getExpansionData('census21_bad_health', 'HE', fetchFn);
		expect(new Set(data.rows.map((r) => r.provision.source))).toEqual(new Set(['declared_area']));
		expect(data.rows.every((r) => r.provision.nationalExcluded)).toBe(true);
		expect(urls.some((u) => u.includes('/by-borough/') || u.includes('/profiles/'))).toBe(false);
		expect(data.provenance.some((p) => p.evidence_type === 'registered_address')).toBe(false);
	});

	it('uses the real population indicator as the denominator and shows its source', async () => {
		const { fetchFn, urls } = fakeFetch();
		const data = await getExpansionData('census21_bad_health', 'HE', fetchFn);
		expect(urls).toContain(`/place/data/indicators/${POPULATION_INDICATOR_ID}.borough.json`);
		expect(data.populationProvenance.source_id).toBe('ons-census21-ts007');
		expect(data.populationProvenance.method).toMatch(/denominator for provision per 10,000/);
	});

	it('carries real provenance for need, population and provision, once each and never illustrative', async () => {
		const { fetchFn } = fakeFetch();
		const data = await getExpansionData('census21_bad_health', 'HE', fetchFn);
		expect(data.provenance.map((p) => p.source_id)).toEqual([
			'ons-census21-ts037',
			'ons-census21-ts007',
			'place-charities-provision-2026-12-04',
			'ukcat-ab48ff3a'
		]);
		expect(data.needProvenance.method).toMatch(/Derived for this tool/);
		expect(data.needMethod).toMatch(/sum of LSOA numerators/);
		expect(data.provenance.some((p) => p.evidence_type === 'illustrative')).toBe(false);

		// Need and population from the same release appear once.
		const age = await getExpansionData('c21_age_65plus', 'HE', fetchFn);
		const ids = age.provenance.map((p) => p.source_id);
		expect(new Set(ids).size).toBe(ids.length);
		expect(ids).toContain('ons-census21-ts007');
	});

	it('falls back to the default indicator and category for unknown ids', async () => {
		const { fetchFn } = fakeFetch();
		const data = await getExpansionData('not-an-indicator', 'ZZ', fetchFn);
		expect(data.indicator.id).toBe(DEFAULT_INDICATOR_ID);
		expect(data.activity.id).toBe(DEFAULT_ACTIVITY_ID);
	});

	it('rejects when a file is missing, so the mode can show an error', async () => {
		const files = { ...FILES };
		delete files['/place/data/charities/provision.json'];
		const { fetchFn } = fakeFetch(files);
		await expect(getExpansionData('census21_bad_health', 'HE', fetchFn)).rejects.toThrow();
	});
});

describe('uniqueProvenance', () => {
	it('keeps the first entry per source_id', () => {
		const a = { source_id: 'a', title: 'first' } as never;
		const b = { source_id: 'b', title: 'b' } as never;
		const a2 = { source_id: 'a', title: 'second' } as never;
		expect(uniqueProvenance([a, b, a2])).toEqual([a, b]);
	});
});

describe('format', () => {
	it('shows a rate with its numerator and denominator', async () => {
		const { fetchFn } = fakeFetch();
		const data = await getExpansionData('census21_bad_health', 'HE', fetchFn);
		expect(needText(rowOf(data.rows, CITY), data.indicator)).toBe('2.1% (168 of 8,000)');
		expect(needCountsLabel(data.indicator)).toBe(
			'Usual residents reporting bad or very bad general health of all usual residents'
		);
		expect(provisionText(rowOf(data.rows, CITY))).toBe(
			'150.0 per 10,000 residents (120 charities of 8,000 residents)'
		);
		expect(provisionShareText(rowOf(data.rows, CITY), data.activity)).toBe(
			'120 of the 401 local charities listing the borough are tagged Health (UK-CAT HE)'
		);
	});

	it('says "No data" for missing values and why the need value is missing', async () => {
		const { fetchFn } = fakeFetch();
		const data = await getExpansionData('census21_bad_health', 'HE', fetchFn);
		const westminster = rowOf(data.rows, WESTMINSTER);
		expect(needText(westminster, data.indicator)).toBe(NO_DATA);
		expect(needStatusNote(westminster)).toBe('not published for this borough');
		expect(provisionText(westminster)).toBe(NO_DATA);
		expect(provisionText(rowOf(data.rows, HACKNEY))).toMatch(
			/^0\.0 per 10,000 residents \(0 charities/
		);

		const bnb = await getExpansionData('mhclg_ta_bnb_children_over_6wk', 'ED', fetchFn);
		expect(needStatusNote(rowOf(bnb.rows, CAMDEN))).toBe('suppressed by the source');
		expect(needText(rowOf(bnb.rows, HACKNEY), bnb.indicator)).toBe('0 households');
	});

	it('shows counts and scores in their own units, and flags a rate published without counts', async () => {
		const { fetchFn } = fakeFetch();
		const imd = await getExpansionData('imd25_imd_avg_score', 'HE', fetchFn);
		expect(needText(rowOf(imd.rows, HACKNEY), imd.indicator)).toBe('22');
		expect(needCountsLabel(imd.indicator)).toBeNull();

		const health = await getExpansionData('census21_bad_health', 'HE', fetchFn);
		const row = rowOf(health.rows, HACKNEY);
		const noCounts = { ...row, need: { ...row.need, numerator: null, denominator: null } };
		expect(needText(noCounts, health.indicator)).toMatch(/numerator and denominator not published/);
	});
});
