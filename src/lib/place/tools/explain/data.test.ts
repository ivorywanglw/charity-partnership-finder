import { beforeEach, describe, expect, it } from 'vitest';
import { resetGeoCache } from '../../real/geo.js';
import { clearIndicatorCache } from '../../real/indicators.js';
import type { SelectedArea } from '../../types.js';
import { boroughForArea, EXPLAIN_INDICATORS, getAreaFigures, type AreaFigure, type AreaFigures } from './data.js';
import { fakeFetch, TOWER_HAMLETS } from './test-fixtures.js';

const towerHamlets: SelectedArea = { code: TOWER_HAMLETS, name: 'Tower Hamlets', level: 'borough' };
const lsoa = (code: string, name = 'Tower Hamlets 001A'): SelectedArea => ({ code, name, level: 'lsoa' });
const ward = (code: string, name: string): SelectedArea => ({ code, name, level: 'ward' });
const fig = (f: AreaFigures, id: string): AreaFigure => {
	const found = f.figures.find((x) => x.indicatorId === id);
	if (!found) throw new Error(`no figure ${id}`);
	return found;
};

beforeEach(() => {
	clearIndicatorCache();
	resetGeoCache();
});

describe('boroughForArea', () => {
	it('places a borough without fetching the lookups', async () => {
		const { fetchFn, urls } = fakeFetch();
		expect(await boroughForArea({ code: 'E09000007', name: 'Camden', level: 'borough' }, fetchFn)).toEqual({
			level: 'borough',
			borough: { code: 'E09000007', name: 'Camden' }
		});
		expect(urls).toEqual([]);
	});

	it('places LSOAs, MSOAs and wards with the ONS lookups', async () => {
		const { fetchFn } = fakeFetch();
		const th = { code: TOWER_HAMLETS, name: 'Tower Hamlets' };
		expect(await boroughForArea(lsoa('E01000001'), fetchFn)).toEqual({ level: 'lsoa', borough: th });
		expect(await boroughForArea({ code: 'e02000001 ', name: 'x', level: 'msoa' }, fetchFn)).toEqual({ level: 'msoa', borough: th });
		expect(await boroughForArea(ward('E05000001', 'Spitalfields'), fetchFn)).toEqual({ level: 'ward', borough: th });
		expect(await boroughForArea(lsoa('E01999999', 'Manchester 001A'), fetchFn)).toBeNull();
	});
});

describe('getAreaFigures', () => {
	it('gives a borough its own figures and London from the 33 borough parts', async () => {
		const { fetchFn, urls } = fakeFetch();
		const f = await getAreaFigures(towerHamlets, fetchFn);
		expect(f.level).toBe('borough');
		expect(f.borough).toEqual({ code: TOWER_HAMLETS, name: 'Tower Hamlets' });

		const age = fig(f, 'census21_age_65_plus');
		expect(age.area).toEqual({ numerator: 129, denominator: 1000, rate: 0.129 });
		expect(age.areaGap).toBeNull();
		expect(age.borough).toBeNull();
		expect(age.london).toEqual({ numerator: 3828, denominator: 33000, rate: 3828 / 33000 });
		expect(age.label).toBe('Residents aged 65 and over');
		expect(age.period).toBe('Census Day 2021');
		expect(age.provenance.source_id).toBe('ons-census21-ts007a');

		const ta = fig(f, 'mhclg_ta_households');
		expect(ta.unit).toBe('per_1000');
		expect(ta.area).toEqual({ numerator: 30, denominator: 1000, rate: 30 });
		expect(ta.london).toEqual({ numerator: 561, denominator: 33000, rate: (561 / 33000) * 1000 });

		// One borough without a denominator means no London figure at all, not a partial sum.
		expect(fig(f, 'dwp_cilif_rel_bhc').london).toEqual({ numerator: null, denominator: null, rate: null });

		// Only borough files: nothing finer, and no lookups for a borough.
		expect(urls.some((u) => /\.(lsoa|msoa|ward)\.json$/.test(u) || u.includes('/geo/'))).toBe(false);
	});

	it('leaves out indicators it cannot load, and says which', async () => {
		const { fetchFn } = fakeFetch();
		const f = await getAreaFigures(towerHamlets, fetchFn);
		expect(f.figures.map((x) => x.indicatorId)).toEqual([
			'census21_age_65_plus',
			'dwp_cilif_rel_bhc',
			'mhclg_ta_households'
		]);
		expect(f.unavailable).toHaveLength(EXPLAIN_INDICATORS.length - 3);
		expect(f.unavailable).toContain('fp24_households_fuel_poor');
	});

	it("uses an area's own figure only where the indicator is published at its level", async () => {
		const { fetchFn } = fakeFetch();
		const f = await getAreaFigures(lsoa('E01000001'), fetchFn);
		expect(f.level).toBe('lsoa');

		const age = fig(f, 'census21_age_65_plus');
		expect(age.area).toEqual({ numerator: 30, denominator: 200, rate: 0.15 });
		expect(age.areaGap).toBeNull();
		expect(age.borough).toEqual({ numerator: 129, denominator: 1000, rate: 0.129 });
		expect(age.provenance.resolution).toBe('LSOA 2021');

		// Borough-only and ward-only indicators are never re-cut to an LSOA.
		for (const id of ['mhclg_ta_households', 'dwp_cilif_rel_bhc']) {
			const x = fig(f, id);
			expect(x.area.rate, id).toBeNull();
			expect(x.areaGap, id).toBe('not_published');
			expect(x.borough?.rate, id).not.toBeNull();
		}
		expect(fig(f, 'mhclg_ta_households').provenance.resolution).toBe('Local housing authority');
	});

	it('keeps suppressed and zero apart', async () => {
		const { fetchFn } = fakeFetch();
		const suppressed = fig(await getAreaFigures(lsoa('E01000002', 'Tower Hamlets 001B'), fetchFn), 'census21_age_65_plus');
		expect(suppressed.area).toEqual({ numerator: null, denominator: null, rate: null });
		expect(suppressed.areaGap).toBe('suppressed');

		const zero = fig(await getAreaFigures(lsoa('E01000003', 'Tower Hamlets 001C'), fetchFn), 'census21_age_65_plus');
		expect(zero.area).toEqual({ numerator: 0, denominator: 150, rate: 0 });
		expect(zero.areaGap).toBeNull();
	});

	it('marks a ward the source does not list as absent and keeps the borough summary', async () => {
		const { fetchFn } = fakeFetch();
		const listed = fig(await getAreaFigures(ward('E05000001', 'Spitalfields'), fetchFn), 'dwp_cilif_rel_bhc');
		expect(listed.area).toEqual({ numerator: 40, denominator: 400, rate: 0.1 });

		const absent = fig(await getAreaFigures(ward('E05000002', 'New Ward'), fetchFn), 'dwp_cilif_rel_bhc');
		expect(absent.areaGap).toBe('absent');
		expect(absent.borough).toEqual({ numerator: 50, denominator: 500, rate: 0.1 });
		expect(absent.provenance.resolution).toBe('Local authority April 2023');
	});

	it('returns no figures for an area outside London', async () => {
		const { fetchFn } = fakeFetch();
		const f = await getAreaFigures(lsoa('E01999999', 'Manchester 001A'), fetchFn);
		expect(f).toEqual({
			requested: lsoa('E01999999', 'Manchester 001A'),
			level: null,
			borough: null,
			figures: [],
			unavailable: []
		});
	});
});
