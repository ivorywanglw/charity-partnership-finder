import { describe, expect, it } from 'vitest';
import { LONDON_BOROUGHS } from '../../boroughs.js';
import { ILLUSTRATIVE } from '../../fake.js';
import type { SelectedArea } from '../../types.js';
import { boroughForArea, getAreaFigures, type AreaFigure, type AreaFigures } from './data.js';
import { compareWord, formatNumber, formatRate, narrate } from './narrate.js';

const figure = (numerator: number | null, denominator: number | null, london = { n: 100, d: 1000 }): AreaFigure => ({
	indicatorId: 'age_65_plus',
	label: 'Aged 65 and over',
	predicate: 'are aged 65 and over',
	base: 'residents',
	area: {
		numerator,
		denominator,
		rate: numerator !== null && denominator ? numerator / denominator : null
	},
	london: { numerator: london.n, denominator: london.d, rate: london.n / london.d },
	period: 'Census 2021',
	provenance: ILLUSTRATIVE
});

const camden: SelectedArea = { code: 'E09000007', name: 'Camden', level: 'borough' };
const data = (figures: AreaFigure[], requested = camden): AreaFigures => ({
	requested,
	shownFor: { code: 'E09000007', name: 'Camden' },
	figures,
	illustrative: true
});

describe('boroughForArea', () => {
	it('matches boroughs by code and LSOAs by name prefix', () => {
		expect(boroughForArea(camden)?.name).toBe('Camden');
		expect(boroughForArea({ code: 'E01004200', name: 'Tower Hamlets 012B', level: 'lsoa' })?.code).toBe('E09000030');
		expect(boroughForArea({ code: 'E01000001', name: 'City of London 001A', level: 'lsoa' })?.code).toBe('E09000001');
		expect(boroughForArea({ code: 'X', name: 'Manchester 001A', level: 'lsoa' })).toBeNull();
	});
});

describe('getAreaFigures', () => {
	it('returns 3-4 illustrative figures with sources', async () => {
		const f = await getAreaFigures(camden);
		expect(f.illustrative).toBe(true);
		expect(f.figures.length).toBeGreaterThanOrEqual(3);
		expect(f.figures.length).toBeLessThanOrEqual(4);
		for (const x of f.figures) expect(x.provenance.evidence_type).toBe('illustrative');
	});
});

describe('narrate', () => {
	it('states numerator, denominator and rate, and compares with London in words', () => {
		const n = narrate(data([figure(150, 1000)]));
		expect(n.sentences[0].text).toBe(
			'In Camden, 150 of 1,000 residents (15.0%) are aged 65 and over. That is higher than the London figure of 10.0% (100 of 1,000).'
		);
	});

	it('keeps zero distinct from missing', () => {
		expect(narrate(data([figure(0, 1000)])).sentences[0].text).toContain('0 of 1,000 residents (0.0%)');
		expect(narrate(data([figure(null, null)])).sentences[0].text).toBe('No data for "Aged 65 and over" in Camden.');
	});

	it('says when figures are for the surrounding borough', () => {
		const lsoa: SelectedArea = { code: 'E01000907', name: 'Camden 001A', level: 'lsoa' };
		expect(narrate(data([figure(1, 10)], lsoa)).intro).toMatch(/Camden 001A is a neighbourhood \(LSOA\) in Camden/);
	});

	it('explains nothing for an area outside London', () => {
		const n = narrate({ requested: { code: 'X', name: 'Elsewhere', level: 'ward' }, shownFor: null, figures: [], illustrative: true });
		expect(n.sentences).toEqual([]);
		expect(n.intro).toMatch(/could not be matched/);
	});

	it('uses the agreed wording and never says "unmet need"', () => {
		const text = JSON.stringify(narrate(data([figure(150, 1000)])));
		expect(text).toContain('worth investigating further');
		expect(text.toLowerCase()).not.toContain('unmet need');
	});

	it('never states a number that is not in the figures', async () => {
		for (const b of LONDON_BOROUGHS) {
			const figures = await getAreaFigures({ code: b.code, name: b.name, level: 'borough' });
			const allowed = new Set<string>();
			for (const f of figures.figures) {
				// Fixed wording such as "aged 65 and over" is part of the indicator, not a figure.
				for (const word of `${f.label} ${f.predicate}`.match(/\d+/g) ?? []) allowed.add(word);
				for (const c of [f.area, f.london]) {
					if (c.numerator !== null) allowed.add(formatNumber(c.numerator));
					if (c.denominator !== null) allowed.add(formatNumber(c.denominator));
					if (c.rate !== null) allowed.add(formatRate(c.rate));
				}
			}
			for (const s of narrate(figures).sentences) {
				for (const token of s.text.match(/\d[\d,.]*%?/g) ?? []) {
					expect(allowed, `${b.name}: ${token} in "${s.text}"`).toContain(token.replace(/[.,]$/, ''));
				}
			}
		}
	});
});

describe('compareWord', () => {
	it('treats rates within half a percentage point as about the same', () => {
		expect(compareWord(0.104, 0.1)).toBe('about the same as');
		expect(compareWord(0.11, 0.1)).toBe('higher than');
		expect(compareWord(0.09, 0.1)).toBe('lower than');
	});
});
