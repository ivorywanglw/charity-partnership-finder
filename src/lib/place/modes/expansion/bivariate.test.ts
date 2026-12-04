import { describe, expect, it } from 'vitest';
import {
	BIVARIATE_COLORS,
	NO_DATA_COLOR,
	bivariateColor,
	bivariateLabel,
	candidateRows,
	classifyBivariate,
	tercileBreaks,
	tercileOf
} from './bivariate.js';

describe('tercileBreaks', () => {
	it('splits 9 values into three groups of three', () => {
		const values = [9, 1, 5, 3, 7, 2, 8, 4, 6];
		const breaks = tercileBreaks(values);
		expect(breaks).not.toBeNull();
		const counts = [0, 0, 0];
		for (const v of values) counts[tercileOf(v, breaks)!]++;
		expect(counts).toEqual([3, 3, 3]);
	});

	it('gives 33 London boroughs 11 per third', () => {
		const values = Array.from({ length: 33 }, (_, i) => i * 1.5);
		const breaks = tercileBreaks(values);
		const counts = [0, 0, 0];
		for (const v of values) counts[tercileOf(v, breaks)!]++;
		expect(counts).toEqual([11, 11, 11]);
	});

	it('ignores missing values instead of treating them as zero', () => {
		expect(tercileBreaks([null, 10, undefined, 20, 30, null])).toEqual(tercileBreaks([10, 20, 30]));
	});

	it('returns null when nothing has a value', () => {
		expect(tercileBreaks([])).toBeNull();
		expect(tercileBreaks([null, null])).toBeNull();
	});

	it('keeps tied values in the same third', () => {
		const breaks = tercileBreaks([1, 2, 2, 2, 2, 3]);
		expect(new Set([2, 2, 2, 2].map((v) => tercileOf(v, breaks))).size).toBe(1);
	});
});

describe('tercileOf', () => {
	it('returns null for missing values and a real class for zero', () => {
		const breaks = [1, 2] as const;
		expect(tercileOf(null, breaks)).toBeNull();
		expect(tercileOf(undefined, breaks)).toBeNull();
		expect(tercileOf(Number.NaN, breaks)).toBeNull();
		expect(tercileOf(0, breaks)).toBe(0);
	});

	it('puts values on a break in the lower class', () => {
		expect(tercileOf(1, [1, 2])).toBe(0);
		expect(tercileOf(2, [1, 2])).toBe(1);
		expect(tercileOf(2.01, [1, 2])).toBe(2);
	});
});

describe('classifyBivariate', () => {
	const rows = [
		{ name: 'Alpha', need: 30, prov: 1 },
		{ name: 'Bravo', need: 10, prov: 9 },
		{ name: 'Charlie', need: 20, prov: 5 },
		{ name: 'Delta', need: null, prov: 4 },
		{ name: 'Echo', need: 29, prov: 0 },
		{ name: 'Foxtrot', need: 12, prov: null },
		{ name: 'Golf', need: 21, prov: 6 }
	];
	const result = classifyBivariate(
		rows,
		(r) => r.need,
		(r) => r.prov
	);
	const byName = Object.fromEntries(result.rows.map((r) => [r.name, r.cell]));

	it('classes need against provision', () => {
		expect(byName.Alpha).toEqual({ need: 2, provision: 0 });
		expect(byName.Bravo).toEqual({ need: 0, provision: 2 });
	});

	it('gives rows with either value missing no cell', () => {
		expect(byName.Delta).toBeNull();
		expect(byName.Foxtrot).toBeNull();
	});

	it('treats zero provision as a value, not as missing', () => {
		expect(byName.Echo).toEqual({ need: 2, provision: 0 });
	});

	it('lists high-need, low-provision candidates alphabetically', () => {
		const shuffled = [...result.rows].reverse();
		expect(candidateRows(shuffled).map((r) => r.name)).toEqual(['Alpha', 'Echo']);
	});
});

describe('colours and labels', () => {
	it('uses a distinct No data colour', () => {
		expect(bivariateColor(null)).toBe(NO_DATA_COLOR);
		expect(BIVARIATE_COLORS.flat()).not.toContain(NO_DATA_COLOR);
		expect(new Set(BIVARIATE_COLORS.flat()).size).toBe(9);
	});

	it('labels cells in plain language', () => {
		expect(bivariateLabel({ need: 2, provision: 0 })).toBe('Higher need, lower provision');
		expect(bivariateLabel({ need: 1, provision: 2 })).toBe('Middle need, higher provision');
		expect(bivariateLabel(null)).toBe('No data');
	});
});
