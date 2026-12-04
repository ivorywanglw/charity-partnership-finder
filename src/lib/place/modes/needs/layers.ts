/** Builds the Needs vs provision map layer from classed values. Pure functions. */
import { LONDON_BOROUGHS } from '#lib/place/boroughs.js';
import type { LayerManifestEntry } from '#lib/place/manifest.js';
import type { AreaLevel, LegendItem, PolygonLayer, Provenance } from '#lib/place/types.js';
import boroughManifest from '#lib/place/published/layers/london-boroughs-2021.json';
import lsoaManifest from '#lib/place/published/layers/london-lsoa-2021.json';
import msoaManifest from '#lib/place/published/layers/london-msoa-2021.json';
import wardManifest from '#lib/place/published/layers/london-wards-2026.json';
import { NO_DATA_COLOR, SEQUENTIAL_PALETTE, type Classification } from './classing.js';
import type { Indicator, IndicatorUnit, IndicatorValues } from './data.js';
import { LEVEL_PLURAL, NO_DATA, describeValue, formatRange, noDataShort } from './format.js';

/** Owner id for `place.setLayers`. */
export const NEEDS_OWNER = 'needs';
export const CHOROPLETH_LAYER_ID = 'needs:choropleth';

const BOUNDARIES: Record<AreaLevel, LayerManifestEntry> = {
	borough: boroughManifest as LayerManifestEntry,
	ward: wardManifest as LayerManifestEntry,
	msoa: msoaManifest as LayerManifestEntry,
	lsoa: lsoaManifest as LayerManifestEntry
};

const OUTLINE_WEIGHT: Record<AreaLevel, number> = { borough: 1.2, ward: 0.6, msoa: 0.5, lsoa: 0.3 };

export function boundaryFor(level: AreaLevel): LayerManifestEntry {
	return BOUNDARIES[level];
}

/**
 * Light-to-dark palette, reversed when a lower value is worse (IMD ranks and deciles, where 1 is
 * most deprived), so darker always points at more of the issue.
 */
export function indicatorPalette(indicator: Pick<Indicator, 'higher_is_worse'>): readonly string[] {
	return indicator.higher_is_worse === false
		? [...SEQUENTIAL_PALETTE].reverse()
		: SEQUENTIAL_PALETTE;
}

export function legendFor(classes: Classification, unit: IndicatorUnit): LegendItem[] {
	return [
		...classes.bins.map((bin): LegendItem => ({
			label: formatRange(bin.min, bin.max, unit),
			swatch: 'fill',
			color: bin.color
		})),
		{ label: NO_DATA, swatch: 'fill', color: NO_DATA_COLOR }
	];
}

/** Choropleth of one indicator at the level of `values` (native or borough summary), selectable. */
export function buildChoroplethLayer(
	indicator: Indicator,
	values: IndicatorValues,
	classes: Classification
): PolygonLayer {
	const boundary = boundaryFor(values.level);
	const tooltipByCode: Record<string, string> = {};
	for (const row of values.rows) {
		const text = describeValue(row, values.measure);
		const reason = row.value === null ? noDataShort(row.status) : '';
		tooltipByCode[row.code] = `${values.label}: ${text}${reason ? ` (${reason})` : ''}`;
	}
	const provenance: Provenance[] = [...values.provenance, boundary.provenance];
	return {
		id: CHOROPLETH_LAYER_ID,
		kind: 'polygon',
		title: `${indicator.label} by ${values.level === 'borough' ? 'borough' : LEVEL_PLURAL[values.level].replace(/s$/, '')}`,
		url: boundary.url,
		featureIdProperty: boundary.feature_id_property,
		labelProperty: boundary.label_property,
		level: values.level,
		order: 20,
		style: {
			color: '#ffffff',
			weight: OUTLINE_WEIGHT[values.level],
			fill_color: NO_DATA_COLOR,
			fill_opacity: 0.74
		},
		fillByCode: classes.colorByCode,
		tooltipByCode,
		selectable: true,
		legend: legendFor(classes, values.measure.unit),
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
