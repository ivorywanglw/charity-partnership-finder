import { describe, expect, it } from 'vitest';
import { NO_DATA_COLOR, SEQUENTIAL_PALETTE, buildClasses } from './classing.js';
import { denominatorNoun, type Indicator, type IndicatorValues, type Measure } from './data.js';
import {
	aggregateRate,
	areaCount,
	describeValue,
	formatFraction,
	formatRange,
	formatValue,
	measureLabel,
	noDataReason
} from './format.js';
import {
	CHOROPLETH_LAYER_ID,
	buildChoroplethLayer,
	indicatorPalette,
	nearestBoroughCode
} from './layers.js';

const indicator: Indicator = {
	id: 'census21_age_65_plus',
	label: 'Residents aged 65 and over',
	theme: 'population_age',
	theme_label: 'Population and age',
	description: '',
	unit: 'percent',
	unit_label: 'proportion (0-1)',
	denominator_label: 'All usual residents',
	denominator_noun: 'usual residents',
	numerator_label: 'Usual residents aged 65+',
	multiplier: 1,
	native_resolution: 'lsoa',
	levels: ['lsoa', 'borough'],
	borough_basis: 'derived',
	evidence_type: 'survey_estimate',
	evidence_detail: null,
	source_id: 'ons-census21-ts007a',
	source_name: 'Census 2021 TS007A: Age by five-year age bands',
	period: '2021-03-21',
	higher_is_worse: true,
	featured: true,
	suggested_activity: 'SW'
};

const values: IndicatorValues = {
	indicator,
	level: 'borough',
	basis: 'derived',
	label: indicator.label,
	measure: indicator,
	method: 'Sum of LSOA numerators / sum of LSOA denominators.',
	provenance: [
		{
			source_id: 'ons-census21-ts007a',
			title: 'Census 2021 TS007A',
			publisher: 'Office for National Statistics',
			source_url: 'https://example.org/ts007a',
			licence: 'OGL-UK-3.0',
			attribution: '',
			retrieved_at: '2026-12-04',
			as_of: '2023-01-01',
			resolution: 'borough',
			evidence_type: 'survey_estimate'
		}
	],
	rows: [
		{
			code: 'E09000002',
			name: 'Barking and Dagenham',
			numerator: 3210,
			denominator: 22600,
			value: 3210 / 22600,
			status: 'available'
		},
		{
			code: 'E09000003',
			name: 'Barnet',
			numerator: null,
			denominator: null,
			value: null,
			status: 'suppressed'
		},
		{
			code: 'E09000004',
			name: 'Bexley',
			numerator: 0,
			denominator: 1000,
			value: 0,
			status: 'available'
		}
	]
};

const rank: Measure = {
	unit: 'rank',
	unit_label: 'rank of 33,755 English LSOAs (1 = most deprived)',
	denominator_label: null,
	denominator_noun: null
};

describe('format', () => {
	it('shows rates with numerator and denominator', () => {
		expect(describeValue(values.rows[0], indicator)).toBe(
			'14.2% (3,210 of 22,600 usual residents)'
		);
		expect(formatFraction(3210, 22600, 'households')).toBe('3,210 of 22,600 households');
	});

	it('shows "No data" for missing values and 0 for zero', () => {
		expect(describeValue(values.rows[1], indicator)).toBe('No data');
		expect(formatValue(null, 'percent')).toBe('No data');
		expect(formatValue(0, 'percent')).toBe('0.0%');
		expect(formatValue(0, 'count')).toBe('0');
		expect(describeValue(values.rows[2], indicator)).toBe('0.0% (0 of 1,000 usual residents)');
	});

	it('formats real rates per 1,000 as published (already scaled), and ranges', () => {
		expect(formatValue(13.41819, 'per_1000')).toBe('13.4 per 1,000');
		expect(formatRange(0.031, 0.045, 'percent')).toBe('3.1% to 4.5%');
		expect(formatRange(2, 4.5, 'per_1000')).toBe('2.0 to 4.5 per 1,000');
		expect(formatRange(0.05, 0.05, 'percent')).toBe('5.0%');
	});

	it('formats ranks, deciles and scores without inventing a denominator', () => {
		expect(formatValue(26525, 'rank')).toBe('26,525');
		expect(formatValue(3, 'decile')).toBe('3');
		expect(formatValue(23.456, 'score')).toBe('23.46');
		expect(formatValue(-0.5, 'score')).toBe('-0.50');
		expect(formatValue(-0.001, 'score')).toBe('0.00');
		expect(formatRange(-0.39, -0.001, 'score')).toBe('-0.39 to 0.00');
		expect(formatRange(1, 3375, 'rank')).toBe('1 to 3,375');
		expect(describeValue({ numerator: null, denominator: null, value: 26525 }, rank)).toBe(
			'26,525'
		);
	});

	it('labels the measure from the source unit and denominator', () => {
		expect(measureLabel(indicator)).toBe('% of usual residents');
		expect(measureLabel(rank)).toBe('rank of 33,755 English LSOAs (1 = most deprived)');
		expect(
			measureLabel({
				unit: 'percent',
				unit_label: "proportion (0-1) of the LA's LSOAs",
				denominator_label: null,
				denominator_noun: null
			})
		).toBe("% of the LA's LSOAs");
		expect(
			measureLabel({
				unit: 'per_1000',
				unit_label: 'per 1,000 households',
				denominator_label: 'Households',
				denominator_noun: 'households'
			})
		).toBe('per 1,000 households');
	});

	it('shortens denominators for "3 of 10 …" text', () => {
		expect(denominatorNoun('All households')).toBe('households');
		expect(
			denominatorNoun(
				'All usual residents aged 16+ (not the economically active; this is not the ILO unemployment rate)'
			)
		).toBe('usual residents aged 16+');
		expect(
			denominatorNoun('Children aged 0-15, ONS mid-2024 estimate (implied: numerator / rate)')
		).toBe('children aged 0-15');
		expect(denominatorNoun(null)).toBeNull();
	});

	it('pools a rate over areas with data, applying the multiplier, never averaging rates', () => {
		expect(aggregateRate(values.rows)).toEqual({
			numerator: 3210,
			denominator: 23600,
			value: 3210 / 23600
		});
		expect(
			aggregateRate(
				[
					{ numerator: 40, denominator: 7375 },
					{ numerator: 1031, denominator: 76836 }
				],
				1000
			)?.value
		).toBeCloseTo((1071 / 84211) * 1000);
		expect(aggregateRate(values.rows, null)).toBeNull();
		expect(aggregateRate([{ numerator: null, denominator: null }])).toBeNull();
	});

	it('explains why a value is missing', () => {
		expect(noDataReason('suppressed')).toMatch(/Suppressed/);
		expect(noDataReason('missing', 'not available / missing data')).toMatch(
			/Source note: not available/
		);
		expect(noDataReason('absent')).toMatch(/publishes no value/);
		expect(areaCount(1, 'msoa')).toBe('1 MSOA');
		expect(areaCount(704, 'ward')).toBe('704 wards');
	});
});

describe('buildChoroplethLayer', () => {
	const classes = buildClasses(values.rows);
	const layer = buildChoroplethLayer(indicator, values, classes);

	it('is a real (not illustrative), selectable borough polygon layer on the published boundaries', () => {
		expect(layer).toMatchObject({
			id: CHOROPLETH_LAYER_ID,
			kind: 'polygon',
			url: '/place/layers/london-boroughs-2021.geojson',
			featureIdProperty: 'code',
			level: 'borough',
			selectable: true
		});
		expect(layer.illustrative).toBeUndefined();
	});

	it('colours missing areas with the no-data colour and keeps a separate legend swatch', () => {
		expect(layer.fillByCode?.E09000003).toBe(NO_DATA_COLOR);
		expect(layer.fillByCode?.E09000004).not.toBe(NO_DATA_COLOR);
		expect(layer.legend?.at(-1)).toEqual({
			label: 'No data',
			swatch: 'fill',
			color: NO_DATA_COLOR
		});
	});

	it('puts value, numerator and denominator in the tooltip, and the reason for no data', () => {
		expect(layer.tooltipByCode?.E09000002).toBe(
			'Residents aged 65 and over: 14.2% (3,210 of 22,600 usual residents)'
		);
		expect(layer.tooltipByCode?.E09000003).toBe(
			'Residents aged 65 and over: No data (suppressed by the source)'
		);
	});

	it('cites the values and the boundaries', () => {
		const sources = (Array.isArray(layer.provenance) ? layer.provenance : [layer.provenance]).map(
			(p) => p.source_id
		);
		expect(sources).toEqual(['ons-census21-ts007a', 'ons-lad-2021-bgc']);
	});

	it('uses the published boundaries at the native level', () => {
		expect(buildChoroplethLayer(indicator, { ...values, level: 'lsoa' }, classes).url).toBe(
			'/place/layers/london-lsoa-2021.geojson'
		);
		expect(buildChoroplethLayer(indicator, { ...values, level: 'msoa' }, classes).url).toBe(
			'/place/layers/london-msoa-2021.geojson'
		);
		const ward = buildChoroplethLayer(indicator, { ...values, level: 'ward' }, classes);
		expect(ward.url).toBe('/place/layers/london-wards-2026.geojson');
		expect(ward.level).toBe('ward');
	});

	it('reverses the palette when a lower value is worse, so darker means more deprived', () => {
		expect(indicatorPalette({ higher_is_worse: true })).toEqual(SEQUENTIAL_PALETTE);
		expect(indicatorPalette({ higher_is_worse: null })).toEqual(SEQUENTIAL_PALETTE);
		expect(indicatorPalette({ higher_is_worse: false })).toEqual([...SEQUENTIAL_PALETTE].reverse());
		const ranked = buildClasses(
			[1, 2, 3, 4, 5].map((v, i) => ({ code: `A${i}`, value: v })),
			5,
			indicatorPalette({ higher_is_worse: false })
		);
		expect(ranked.colorByCode.A0).toBe(SEQUENTIAL_PALETTE.at(-1));
	});
});

describe('nearestBoroughCode', () => {
	it('finds the borough for a central point and nothing far outside London', () => {
		expect(nearestBoroughCode(51.5145, -0.0922)).toBe('E09000001');
		expect(nearestBoroughCode(53.48, -2.24)).toBeNull();
	});
});
