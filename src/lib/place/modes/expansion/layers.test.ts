import type { FeatureCollection } from 'geojson';
import { describe, expect, it } from 'vitest';
import type { LayerManifestEntry } from '#lib/place/manifest.js';
import boroughManifest from '#lib/place/published/layers/london-boroughs-2021.json';
import { clearCharitiesCache } from '#lib/place/real/charities.js';
import { clearIndicatorCache } from '#lib/place/real/indicators.js';
import { NO_DATA_COLOR, classifyBivariate } from './bivariate.js';
import { getExpansionData } from './data.js';
import { needText, provisionText } from './format.js';
import { BIVARIATE_LAYER_ID, SELECTED_LAYER_ID, bivariateLayer, selectedLayer } from './layers.js';
import { axisCap, niceDomain } from './scale.js';
import { CAMDEN, fakeFetch } from './test-fixture.js';

const boundary = boroughManifest as unknown as LayerManifestEntry;

describe('bivariateLayer', async () => {
	clearIndicatorCache();
	clearCharitiesCache();
	const data = await getExpansionData('census21_bad_health', 'HE', fakeFetch().fetchFn);
	const { rows } = classifyBivariate(
		data.rows,
		(r) => r.need.value,
		(r) => r.provision.per10k
	);
	const layer = bivariateLayer(boundary, data, rows);

	it('is a selectable borough choropleth over the real boundaries, on real data', () => {
		expect(layer.id).toBe(BIVARIATE_LAYER_ID);
		expect(layer.kind).toBe('polygon');
		expect(layer.url).toBe(boundary.url);
		expect(layer.featureIdProperty).toBe('code');
		expect(layer.selectable).toBe(true);
		expect(layer.illustrative).toBeFalsy();
		const provenance = Array.isArray(layer.provenance) ? layer.provenance : [layer.provenance];
		expect(provenance.some((p) => p.evidence_type === 'illustrative')).toBe(false);
		expect(provenance.map((p) => p.source_id)).toEqual([
			...data.provenance.map((p) => p.source_id),
			boundary.provenance.source_id
		]);
		expect(new Set(provenance.map((p) => p.source_id)).size).toBe(provenance.length);
	});

	it('colours all 33 boroughs, with missing values in the No data colour', () => {
		expect(Object.keys(layer.fillByCode ?? {})).toHaveLength(33);
		expect(rows.some((r) => r.cell === null)).toBe(true);
		for (const row of rows) {
			const missing = row.need.value === null || row.provision.per10k === null;
			expect(layer.fillByCode?.[row.code] === NO_DATA_COLOR).toBe(missing);
		}
	});

	it('says why a need value is missing in the tooltip', async () => {
		const bnb = await getExpansionData('mhclg_ta_bnb_children_over_6wk', 'ED', fakeFetch().fetchFn);
		const classified = classifyBivariate(
			bnb.rows,
			(r) => r.need.value,
			(r) => r.provision.per10k
		).rows;
		const tip = bivariateLayer(boundary, bnb, classified).tooltipByCode?.[CAMDEN] ?? '';
		expect(tip).toContain('No data (suppressed by the source)');
		expect(tip).not.toMatch(/illustrative/i);
	});

	it('shows raw values with numerator and denominator in the tooltip', () => {
		const row = rows.find((r) => r.cell !== null)!;
		const tip = layer.tooltipByCode?.[row.code] ?? '';
		expect(tip).toContain(needText(row, data.indicator));
		expect(tip).toContain(provisionText(row));
		expect(tip).toMatch(/ of /);
	});

	it('has a 3x3 legend plus a separate No data swatch', () => {
		expect(layer.legend).toHaveLength(10);
		expect(layer.legend?.at(-1)).toEqual({ label: 'No data', swatch: 'fill', color: NO_DATA_COLOR });
	});
});

describe('selectedLayer', () => {
	const fc: FeatureCollection = {
		type: 'FeatureCollection',
		features: [
			{
				type: 'Feature',
				properties: { code: 'E09000012', name: 'Hackney' },
				geometry: { type: 'Point', coordinates: [0, 0] }
			}
		]
	};

	it('outlines only the selected borough', () => {
		const layer = selectedLayer(boundary, fc, 'E09000012');
		expect(layer?.id).toBe(SELECTED_LAYER_ID);
		expect(layer?.data?.features).toHaveLength(1);
		expect(layer?.style.fill_opacity).toBe(0);
	});

	it('returns null without boundaries, selection or a matching borough', () => {
		expect(selectedLayer(boundary, null, 'E09000012')).toBeNull();
		expect(selectedLayer(boundary, fc, null)).toBeNull();
		expect(selectedLayer(boundary, fc, 'E01000001')).toBeNull();
	});
});

describe('axisCap', () => {
	it('caps the axis below a value far beyond the rest', () => {
		expect(axisCap([3, 4, 2, 5, 6, 4.5, 171])).toBe(6);
	});

	it('returns null when nothing is far out, or when capping would hide every positive value', () => {
		expect(axisCap([1, 2, 3, 4, 5, 6, 7, 8, 9])).toBeNull();
		expect(axisCap([0, 0, 0, 0, 0, 5])).toBeNull();
		expect(axisCap([1, 50])).toBeNull();
	});
});

describe('niceDomain', () => {
	it('rounds the domain out to nice ticks', () => {
		expect(niceDomain(0.3, 8.7, 4)).toEqual({ domain: [0, 10], ticks: [0, 2, 4, 6, 8, 10] });
		expect(niceDomain(0.031, 0.27, 4).ticks).toEqual([0, 0.05, 0.1, 0.15, 0.2, 0.25, 0.3]);
	});

	it('copes with a single value', () => {
		const { domain } = niceDomain(5, 5);
		expect(domain[0]).toBeLessThan(5);
		expect(domain[1]).toBeGreaterThan(5);
	});
});
