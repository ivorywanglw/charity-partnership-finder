import { describe, expect, it } from 'vitest';
import { NO_DATA_COLOR, buildClasses } from './classing.js';
import { getIndicatorValues, getProvisionCounts, listIndicators, type Indicator, type IndicatorValues } from './data.js';
import { aggregateRate, describeValue, formatFraction, formatRange, formatValue } from './format.js';
import { CHOROPLETH_LAYER_ID, buildChoroplethLayer, nearestBoroughCode } from './layers.js';

const indicator: Indicator = {
	id: 'test',
	label: 'Population aged 65+',
	theme: 'Population',
	description: '',
	unit: 'percent',
	denominator_label: 'residents',
	native_resolution: 'lsoa',
	evidence_type: 'survey_estimate',
	source_name: 'Test source',
	period: '2021',
	higher_is_worse: null,
	suggested_activity: 'older-people'
};

const values: IndicatorValues = {
	indicator,
	level: 'borough',
	illustrative: true,
	provenance: [
		{
			source_id: 'illustrative-test',
			title: 'Illustrative',
			publisher: 'Demo',
			source_url: '',
			licence: 'n/a',
			attribution: '',
			retrieved_at: '2026-12-04',
			as_of: '2026-12-04',
			resolution: 'borough',
			evidence_type: 'illustrative'
		}
	],
	rows: [
		{ code: 'E09000002', name: 'Barking and Dagenham', numerator: 3210, denominator: 22600, value: 3210 / 22600 },
		{ code: 'E09000003', name: 'Barnet', numerator: null, denominator: null, value: null },
		{ code: 'E09000004', name: 'Bexley', numerator: 0, denominator: 1000, value: 0 }
	]
};

describe('format', () => {
	it('shows rates with numerator and denominator', () => {
		expect(describeValue(values.rows[0], indicator)).toBe('14.2% (3,210 of 22,600 residents)');
		expect(formatFraction(3210, 22600, 'households')).toBe('3,210 of 22,600 households');
	});

	it('shows "No data" for missing values and 0 for zero', () => {
		expect(describeValue(values.rows[1], indicator)).toBe('No data');
		expect(formatValue(null, 'percent')).toBe('No data');
		expect(formatValue(0, 'percent')).toBe('0.0%');
		expect(describeValue(values.rows[2], indicator)).toBe('0.0% (0 of 1,000 residents)');
	});

	it('formats rates per 1,000 and ranges', () => {
		expect(formatValue(0.0142, 'per_1000')).toBe('14.2 per 1,000');
		expect(formatRange(0.031, 0.045, 'percent')).toBe('3.1% to 4.5%');
		expect(formatRange(0.002, 0.0045, 'per_1000')).toBe('2.0 to 4.5 per 1,000');
		expect(formatRange(0.05, 0.05, 'percent')).toBe('5.0%');
	});

	it('pools a rate only over areas with data', () => {
		expect(aggregateRate(values.rows)).toEqual({ numerator: 3210, denominator: 23600, value: 3210 / 23600 });
		expect(aggregateRate([{ numerator: null, denominator: null }])).toBeNull();
	});
});

describe('buildChoroplethLayer', () => {
	const classes = buildClasses(values.rows);
	const layer = buildChoroplethLayer(indicator, values, classes);

	it('is an illustrative, selectable borough polygon layer on the published boundaries', () => {
		expect(layer).toMatchObject({
			id: CHOROPLETH_LAYER_ID,
			kind: 'polygon',
			url: '/place/layers/london-boroughs-2021.geojson',
			featureIdProperty: 'code',
			level: 'borough',
			selectable: true,
			illustrative: true
		});
	});

	it('colours missing areas with the no-data colour and keeps a separate legend swatch', () => {
		expect(layer.fillByCode?.E09000003).toBe(NO_DATA_COLOR);
		expect(layer.fillByCode?.E09000004).not.toBe(NO_DATA_COLOR);
		expect(layer.legend?.at(-1)).toEqual({ label: 'No data', swatch: 'fill', color: NO_DATA_COLOR });
	});

	it('puts value, numerator and denominator in the tooltip', () => {
		expect(layer.tooltipByCode?.E09000002).toBe(
			'Population aged 65+: 14.2% (3,210 of 22,600 residents) · Illustrative'
		);
		expect(layer.tooltipByCode?.E09000003).toBe('Population aged 65+: No data · Illustrative');
	});

	it('cites the values and the boundaries', () => {
		const sources = (Array.isArray(layer.provenance) ? layer.provenance : [layer.provenance]).map((p) => p.source_id);
		expect(sources).toEqual(['illustrative-test', 'ons-lad-2021-bgc']);
	});

	it('uses the LSOA boundaries for neighbourhood detail', () => {
		const lsoa = buildChoroplethLayer(indicator, { ...values, level: 'lsoa' }, classes);
		expect(lsoa.url).toBe('/place/layers/london-lsoa-2021.geojson');
		expect(lsoa.level).toBe('lsoa');
	});
});

describe('illustrative data', () => {
	it('lists ten indicators, each with source, resolution and evidence type', async () => {
		const list = await listIndicators();
		expect(list).toHaveLength(10);
		for (const i of list) {
			expect(i.source_name).not.toBe('');
			expect(['lsoa', 'msoa', 'ward', 'borough']).toContain(i.native_resolution);
		}
	});

	it('returns stable borough values marked illustrative, with numerator and denominator', async () => {
		const a = await getIndicatorValues('bad-health', 'borough');
		const b = await getIndicatorValues('bad-health', 'borough');
		expect(a.rows).toEqual(b.rows);
		expect(a.rows).toHaveLength(33);
		expect(a.illustrative).toBe(true);
		expect(a.provenance[0].evidence_type).toBe('illustrative');
		for (const r of a.rows) {
			if (r.value === null) expect(r.numerator).toBeNull();
			else expect(r.value).toBeCloseTo(r.numerator! / r.denominator!);
		}
	});

	it('refuses LSOA values for indicators not published for LSOAs', async () => {
		await expect(getIndicatorValues('temporary-accommodation', 'lsoa')).rejects.toThrow();
	});

	it('gives provision counts per borough with a basis', async () => {
		const p = await getProvisionCounts('food');
		expect(p.rows).toHaveLength(33);
		expect(p.illustrative).toBe(true);
		for (const r of p.rows) expect(['open_referral', 'declared_areas']).toContain(r.basis);
	});
});

describe('nearestBoroughCode', () => {
	it('finds the borough for a central point and nothing far outside London', () => {
		expect(nearestBoroughCode(51.5145, -0.0922)).toBe('E09000001');
		expect(nearestBoroughCode(53.48, -2.24)).toBeNull();
	});
});
