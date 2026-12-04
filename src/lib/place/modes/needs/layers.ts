/** Builds the Needs vs provision map layer from classed values. Pure functions. */
import { LONDON_BOROUGHS } from '#lib/place/boroughs.js';
import type { LayerManifestEntry } from '#lib/place/manifest.js';
import type { LegendItem, PolygonLayer, Provenance } from '#lib/place/types.js';
import boroughManifest from '#lib/place/published/layers/london-boroughs-2021.json';
import lsoaManifest from '#lib/place/published/layers/london-lsoa-2021.json';
import { NO_DATA_COLOR, type Classification } from './classing.js';
import type { Indicator, IndicatorValues, ValueLevel } from './data.js';
import { describeValue, formatRange, NO_DATA } from './format.js';

/** Owner id for `place.setLayers`. */
export const NEEDS_OWNER = 'needs';
export const CHOROPLETH_LAYER_ID = 'needs:choropleth';

const BOUNDARIES: Record<ValueLevel, LayerManifestEntry> = {
	borough: boroughManifest as LayerManifestEntry,
	lsoa: lsoaManifest as LayerManifestEntry
};

export function boundaryFor(level: ValueLevel): LayerManifestEntry {
	return BOUNDARIES[level];
}

export function legendFor(classes: Classification, indicator: Pick<Indicator, 'unit'>): LegendItem[] {
	return [
		...classes.bins.map(
			(bin): LegendItem => ({ label: formatRange(bin.min, bin.max, indicator.unit), swatch: 'fill', color: bin.color })
		),
		{ label: NO_DATA, swatch: 'fill', color: NO_DATA_COLOR }
	];
}

/** Choropleth of one indicator at borough or LSOA level, selectable, marked illustrative. */
export function buildChoroplethLayer(
	indicator: Indicator,
	values: IndicatorValues,
	classes: Classification
): PolygonLayer {
	const boundary = boundaryFor(values.level);
	const tooltipByCode: Record<string, string> = {};
	for (const row of values.rows) {
		tooltipByCode[row.code] =
			`${indicator.label}: ${describeValue(row, indicator)}${values.illustrative ? ' · Illustrative' : ''}`;
	}
	const provenance: Provenance[] = [...values.provenance, boundary.provenance];
	return {
		id: CHOROPLETH_LAYER_ID,
		kind: 'polygon',
		title: `${indicator.label} by ${values.level === 'lsoa' ? 'LSOA' : 'borough'}`,
		url: boundary.url,
		featureIdProperty: boundary.feature_id_property,
		labelProperty: boundary.label_property,
		level: values.level,
		order: 20,
		style: {
			color: '#ffffff',
			weight: values.level === 'lsoa' ? 0.3 : 1.2,
			fill_color: NO_DATA_COLOR,
			fill_opacity: 0.74
		},
		fillByCode: classes.colorByCode,
		tooltipByCode,
		selectable: true,
		illustrative: values.illustrative,
		legend: legendFor(classes, indicator),
		provenance
	};
}

/** Nearest borough by centroid, or null when the point is further than `maxKm` from every centroid. */
export function nearestBoroughCode(lat: number, lng: number, maxKm = 25): string | null {
	let best: string | null = null;
	let bestKm = Infinity;
	const kx = 111.32 * Math.cos((lat * Math.PI) / 180);
	for (const b of LONDON_BOROUGHS) {
		const km = Math.hypot((b.lat - lat) * 110.57, (b.lng - lng) * kx);
		if (km < bestKm) {
			bestKm = km;
			best = b.code;
		}
	}
	return bestKm <= maxKm ? best : null;
}
