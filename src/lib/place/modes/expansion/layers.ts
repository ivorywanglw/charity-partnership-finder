/** Map layers for Expansion candidates: the bivariate choropleth and the selected-borough outline. */
import type { Feature, FeatureCollection } from 'geojson';
import { polygonLayerFromManifest, type LayerManifestEntry } from '#lib/place/manifest.js';
import type { LegendItem, PolygonLayer } from '#lib/place/types.js';
import {
	BIVARIATE_COLORS,
	NO_DATA_COLOR,
	bivariateColor,
	bivariateLabel,
	type Classified,
	type Tercile
} from './bivariate.js';
import { uniqueProvenance, type ExpansionData, type ExpansionRow } from './data.js';
import { needStatusNote, needText, provisionText } from './format.js';

export const OWNER = 'expansion';
export const BIVARIATE_LAYER_ID = 'expansion:bivariate';
export const SELECTED_LAYER_ID = 'expansion:selected';
export const SELECTED_COLOR = '#b45309';

const T: Tercile[] = [0, 1, 2];

/** Nine bivariate cells (need low to high, provision low to high), then "No data". */
export function bivariateLegend(): LegendItem[] {
	return [
		...T.flatMap((need) =>
			T.map((provision) => ({
				label: bivariateLabel({ need, provision }),
				swatch: 'fill' as const,
				color: BIVARIATE_COLORS[need][provision]
			}))
		),
		{ label: 'No data', swatch: 'fill', color: NO_DATA_COLOR }
	];
}

/** Borough choropleth coloured by bivariate cell, with raw values and their sources in the tooltip. */
export function bivariateLayer(
	boundary: LayerManifestEntry,
	data: ExpansionData,
	rows: Classified<ExpansionRow>[]
): PolygonLayer {
	const fillByCode: Record<string, string> = {};
	const tooltipByCode: Record<string, string> = {};
	for (const row of rows) {
		fillByCode[row.code] = bivariateColor(row.cell);
		const status = needStatusNote(row);
		tooltipByCode[row.code] = [
			bivariateLabel(row.cell),
			`Need: ${needText(row, data.indicator)}${status ? ` (${status})` : ''}`,
			`Provision: ${provisionText(row)}`
		].join(' · ');
	}
	return polygonLayerFromManifest(boundary, {
		id: BIVARIATE_LAYER_ID,
		title: `${data.indicator.label} against local ${data.activity.label} charities`,
		order: 20,
		level: 'borough',
		style: { color: '#ffffff', weight: 1, fill_color: NO_DATA_COLOR, fill_opacity: 0.78 },
		fillByCode,
		tooltipByCode,
		selectable: true,
		legend: bivariateLegend(),
		provenance: uniqueProvenance([...data.provenance, boundary.provenance])
	});
}

/** Thick outline around the selected borough, or null when it is not a borough in the data. */
export function selectedLayer(
	boundary: LayerManifestEntry,
	boundaries: FeatureCollection | null,
	code: string | null
): PolygonLayer | null {
	if (!boundaries || !code) return null;
	const feature = boundaries.features.find(
		(f: Feature) => String(f.properties?.[boundary.feature_id_property] ?? '') === code
	);
	if (!feature) return null;
	const name = String(feature.properties?.[boundary.label_property] ?? code);
	return {
		id: SELECTED_LAYER_ID,
		title: `Selected borough: ${name}`,
		kind: 'polygon',
		data: { type: 'FeatureCollection', features: [feature] },
		featureIdProperty: boundary.feature_id_property,
		labelProperty: boundary.label_property,
		level: 'borough',
		order: 21,
		style: { color: SELECTED_COLOR, weight: 3.5, fill_opacity: 0 },
		legend: [{ label: 'Selected borough', swatch: 'outline', color: SELECTED_COLOR }],
		provenance: boundary.provenance
	};
}
