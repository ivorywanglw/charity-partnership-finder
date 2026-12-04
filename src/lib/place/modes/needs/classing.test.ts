import { describe, expect, it } from 'vitest';
import {
	NO_DATA_COLOR,
	SEQUENTIAL_PALETTE,
	buildClasses,
	classify,
	paletteFor,
	quantileBreaks
} from './classing.js';

const rows = (values: (number | null)[]) => values.map((value, i) => ({ code: `A${i}`, value }));

describe('quantileBreaks', () => {
	it('splits ten values into five classes of two', () => {
		expect(quantileBreaks([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])).toEqual([2, 4, 6, 8]);
	});

	it('ignores order, null-like and non-finite values', () => {
		expect(quantileBreaks([10, 1, 9, 2, 8, 3, 7, 4, 6, 5, NaN, Infinity])).toEqual([2, 4, 6, 8]);
	});

	it('gives fewer breaks when values repeat, never a break at the maximum', () => {
		expect(quantileBreaks([0, 0, 0, 1, 1])).toEqual([0]);
		expect(quantileBreaks([3, 3, 3])).toEqual([]);
	});

	it('returns no breaks for no values', () => {
		expect(quantileBreaks([])).toEqual([]);
	});
});

describe('classify', () => {
	it('treats breaks as inclusive upper bounds', () => {
		const breaks = [2, 4, 6, 8];
		expect(classify(1, breaks)).toBe(0);
		expect(classify(2, breaks)).toBe(0);
		expect(classify(2.01, breaks)).toBe(1);
		expect(classify(8, breaks)).toBe(3);
		expect(classify(9, breaks)).toBe(4);
	});
});

describe('paletteFor', () => {
	it('uses the full palette for five classes and spreads fewer classes light to dark', () => {
		expect(paletteFor(5)).toEqual([...SEQUENTIAL_PALETTE]);
		expect(paletteFor(2)).toEqual([SEQUENTIAL_PALETTE[0], SEQUENTIAL_PALETTE[4]]);
		expect(paletteFor(1)).toEqual([SEQUENTIAL_PALETTE[2]]);
		expect(paletteFor(0)).toEqual([]);
	});

	it('never uses the no-data colour', () => {
		expect(SEQUENTIAL_PALETTE).not.toContain(NO_DATA_COLOR);
	});
});

describe('buildClasses', () => {
	it('keeps no data apart from zero', () => {
		const c = buildClasses(rows([0, null, 0.1, 0.2, 0.3, 0.4, NaN]));
		expect(c.noDataCount).toBe(2);
		expect(c.colorByCode.A1).toBe(NO_DATA_COLOR);
		expect(c.colorByCode.A6).toBe(NO_DATA_COLOR);
		expect(c.classByCode.A1).toBeNull();
		expect(c.classByCode.A0).toBe(0);
		expect(c.colorByCode.A0).not.toBe(NO_DATA_COLOR);
		expect(c.bins.reduce((n, b) => n + b.count, 0)).toBe(5);
	});

	it('reports actual min and max per class, in increasing order', () => {
		const values = Array.from({ length: 33 }, (_, i) => ((i * 7919) % 33) / 100);
		const c = buildClasses(rows(values));
		expect(c.bins).toHaveLength(5);
		expect(c.bins.map((b) => b.count)).toEqual([7, 7, 6, 7, 6]);
		expect(c.bins[0].min).toBe(0);
		expect(c.bins[4].max).toBe(0.32);
		for (let i = 1; i < c.bins.length; i++) expect(c.bins[i].min).toBeGreaterThan(c.bins[i - 1].max);
	});

	it('never produces an empty class', () => {
		for (let seed = 1; seed < 40; seed++) {
			const values = Array.from({ length: seed }, (_, i) => Math.round(((i * 37 + seed * 11) % 17) / 3));
			const c = buildClasses(rows(values));
			for (const bin of c.bins) expect(bin.count).toBeGreaterThan(0);
			expect(c.bins.reduce((n, b) => n + b.count, 0)).toBe(values.length);
		}
	});

	it('gives one class when every value is the same', () => {
		const c = buildClasses(rows([5, 5, 5]));
		expect(c.bins).toHaveLength(1);
		expect(c.bins[0]).toMatchObject({ min: 5, max: 5, count: 3 });
	});

	it('marks every area as no data when nothing has a value', () => {
		const c = buildClasses(rows([null, null]));
		expect(c.bins).toEqual([]);
		expect(c.noDataCount).toBe(2);
		expect(Object.values(c.colorByCode)).toEqual([NO_DATA_COLOR, NO_DATA_COLOR]);
	});
});
