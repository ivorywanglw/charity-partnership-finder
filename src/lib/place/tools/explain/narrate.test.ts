import { beforeEach, describe, expect, it } from 'vitest';
import { resetGeoCache } from '../../real/geo.js';
import { clearIndicatorCache } from '../../real/indicators.js';
import type { AreaLevel, Provenance, SelectedArea } from '../../types.js';
import { getAreaFigures, type AreaFigure, type AreaFigures, type Count, type Gap } from './data.js';
import { compareWord, formatNumber, formatRate, narrate } from './narrate.js';
import { fakeFetch, TOWER_HAMLETS } from './test-fixtures.js';

const SOURCE: Provenance = {
	source_id: 'ons-census21-ts007a',
	title: 'Census 2021 TS007A',
	publisher: 'Office for National Statistics',
	source_url: 'https://example.org',
	licence: 'OGL-UK-3.0',
	attribution: 'Source: ONS',
	retrieved_at: '2026-12-04',
	as_of: '2022-11-02',
	resolution: 'LSOA 2021',
	evidence_type: 'survey_estimate'
};

const count = (numerator: number | null, denominator: number | null, rate = numerator !== null && denominator ? numerator / denominator : null): Count => ({
	numerator,
	denominator,
	rate
});
const NONE = count(null, null, null);

const figure = (over: Partial<AreaFigure> = {}): AreaFigure => ({
	indicatorId: 'census21_age_65_plus',
	label: 'Residents aged 65 and over',
	predicate: 'are aged 65 and over',
	base: 'residents',
	unit: 'share',
	nativeLevel: 'lsoa',
	period: 'Census Day 2021',
	area: count(150, 1000),
	areaGap: null,
	borough: null,
	london: count(100, 1000),
	provenance: SOURCE,
	...over
});

const camden: SelectedArea = { code: 'E09000007', name: 'Camden', level: 'borough' };
const camdenLsoa: SelectedArea = { code: 'E01000907', name: 'Camden 001A', level: 'lsoa' };
const data = (figures: AreaFigure[], requested = camden, level: AreaLevel = requested.level): AreaFigures => ({
	requested,
	level,
	borough: { code: 'E09000007', name: 'Camden' },
	figures,
	unavailable: []
});

describe('narrate, for a borough', () => {
	it('states numerator, denominator and rate, and compares with London in words', () => {
		const n = narrate(data([figure()]));
		expect(n.intro).toBe('Figures for Camden, each compared with London as a whole.');
		expect(n.sentences[0].text).toBe(
			'In Camden, 150 of 1,000 residents (15.0%) are aged 65 and over. That is higher than the London figure of 10.0% (100 of 1,000).'
		);
		expect(n.sentences[0].period).toBe('Census Day 2021');
		expect(n.sentences[0].provenance).toBe(SOURCE);
	});

	it('writes rates per 1,000 as rates per 1,000', () => {
		const ta = figure({
			indicatorId: 'mhclg_ta_households',
			base: 'households',
			predicate: 'were in temporary accommodation on the snapshot date',
			unit: 'per_1000',
			area: count(30, 1000, 30),
			london: count(561, 33000, 17)
		});
		expect(narrate(data([ta])).sentences[0].text).toBe(
			'In Camden, 30 of 1,000 households (30.0 per 1,000) were in temporary accommodation on the snapshot date. That is higher than the London figure of 17.0 per 1,000 (561 of 33,000).'
		);
	});

	it('keeps zero distinct from missing', () => {
		expect(narrate(data([figure({ area: count(0, 1000) })])).sentences[0].text).toContain('0 of 1,000 residents (0.0%)');
		expect(narrate(data([figure({ area: NONE, areaGap: 'missing' })])).sentences[0].text).toBe(
			'No data for "Residents aged 65 and over" in Camden. The source lists Camden without a figure.'
		);
	});

	it('says when there is no London figure', () => {
		expect(narrate(data([figure({ london: NONE })])).sentences[0].text).toMatch(/There is no London figure to compare with\.$/);
	});

	it('gives the rate alone when the source publishes no counts', () => {
		expect(narrate(data([figure({ area: count(null, null, 0.15) })])).sentences[0].text).toBe(
			'In Camden, 15.0% of residents are aged 65 and over (the source does not publish the counts). That is higher than the London figure of 10.0% (100 of 1,000).'
		);
	});
});

describe('narrate, for a smaller area', () => {
	it("compares the area's own figure with its borough and London", () => {
		const n = narrate(data([figure({ area: count(30, 200), borough: count(120, 1000) })], camdenLsoa));
		expect(n.intro).toMatch(/^Camden 001A is a neighbourhood \(LSOA\) in Camden\. Each figure is for Camden 001A where/);
		expect(n.sentences[0].text).toBe(
			'In Camden 001A, 30 of 200 residents (15.0%) are aged 65 and over. That is higher than the Camden figure of 12.0% (120 of 1,000) and higher than the London figure of 10.0% (100 of 1,000).'
		);
	});

	it.each<[Gap, string]>([
		['not_published', 'This figure is not published for single LSOAs.'],
		['absent', 'The source publishes no figure for Camden 001A.'],
		['suppressed', 'The source withheld the figure for Camden 001A to protect privacy.'],
		['missing', 'The source lists Camden 001A without a figure.']
	])('falls back to the borough summary when the area figure is %s, and says why', (gap, why) => {
		const n = narrate(data([figure({ area: NONE, areaGap: gap, borough: count(120, 1000) })], camdenLsoa));
		expect(n.sentences[0].text).toBe(
			`${why} In Camden as a whole, 120 of 1,000 residents (12.0%) are aged 65 and over. That is higher than the London figure of 10.0% (100 of 1,000).`
		);
	});

	it('says when no figure is for the area itself', () => {
		const n = narrate(data([figure({ area: NONE, areaGap: 'not_published', borough: count(120, 1000) })], camdenLsoa));
		expect(n.intro).toMatch(/None of these figures is available for Camden 001A itself, so they are for the whole of Camden\./);
	});

	it('says "No data" when neither the area nor the borough has a figure', () => {
		const n = narrate(data([figure({ area: NONE, areaGap: 'suppressed', borough: NONE })], camdenLsoa));
		expect(n.sentences[0].text).toBe(
			'No data for "Residents aged 65 and over" in Camden 001A. The source withheld the figure for Camden 001A to protect privacy.'
		);
	});
});

describe('narrate, edges and wording', () => {
	it('explains nothing for an area outside London', () => {
		const n = narrate({ requested: { code: 'X', name: 'Elsewhere', level: 'ward' }, level: null, borough: null, figures: [], unavailable: [] });
		expect(n.sentences).toEqual([]);
		expect(n.intro).toMatch(/could not be matched/);
	});

	it('mentions figures that could not be loaded', () => {
		const n = narrate({ ...data([figure()]), unavailable: ['a', 'b'] });
		expect(n.limitations.some((l) => l.startsWith('2 of the usual figures could not be loaded'))).toBe(true);
	});

	it('uses the agreed wording, never says "unmet need" and is never marked illustrative', () => {
		const text = JSON.stringify(narrate(data([figure()])));
		expect(text).toContain('worth investigating further');
		expect(text.toLowerCase()).not.toContain('unmet need');
		expect(text.toLowerCase()).not.toContain('illustrative');
	});

	it('never states a number that is not in the figures', async () => {
		const areas: SelectedArea[] = [
			{ code: TOWER_HAMLETS, name: 'Tower Hamlets', level: 'borough' },
			{ code: 'E01000001', name: 'Tower Hamlets 001A', level: 'lsoa' },
			{ code: 'E01000002', name: 'Tower Hamlets 001B', level: 'lsoa' },
			{ code: 'E02000001', name: 'Tower Hamlets 001', level: 'msoa' },
			{ code: 'E05000001', name: 'Spitalfields', level: 'ward' },
			{ code: 'E05000002', name: 'New Ward', level: 'ward' }
		];
		for (const area of areas) {
			clearIndicatorCache();
			resetGeoCache();
			const figures = await getAreaFigures(area, fakeFetch().fetchFn);
			expect(figures.figures.length).toBeGreaterThan(0);
			const allowed = new Set<string>(['1,000']); // "per 1,000" is part of the unit
			for (const word of area.name.match(/\d+/g) ?? []) allowed.add(word);
			for (const f of figures.figures) {
				// Fixed wording such as "aged 65 and over" is part of the indicator, not a figure.
				for (const word of `${f.label} ${f.predicate} ${f.base}`.match(/\d+/g) ?? []) allowed.add(word);
				for (const c of [f.area, f.borough, f.london]) {
					if (!c) continue;
					if (c.numerator !== null) allowed.add(formatNumber(c.numerator));
					if (c.denominator !== null) allowed.add(formatNumber(c.denominator));
					if (c.rate !== null) allowed.add(formatRate(c.rate, f.unit).split(' ')[0]);
				}
			}
			for (const s of narrate(figures).sentences) {
				for (const token of s.text.match(/\d[\d,.]*%?/g) ?? []) {
					expect(allowed, `${area.name}: ${token} in "${s.text}"`).toContain(token.replace(/[.,]$/, ''));
				}
			}
		}
	});
});

describe('compareWord', () => {
	it('treats shares within half a percentage point as about the same', () => {
		expect(compareWord(0.104, 0.1)).toBe('about the same as');
		expect(compareWord(0.11, 0.1)).toBe('higher than');
		expect(compareWord(0.09, 0.1)).toBe('lower than');
	});

	it('treats rates per 1,000 within 0.5 as about the same', () => {
		expect(compareWord(17.3, 17, 'per_1000')).toBe('about the same as');
		expect(compareWord(18, 17, 'per_1000')).toBe('higher than');
	});
});
