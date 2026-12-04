/**
 * Table alternative for any Place layer: the same data the map draws, as rows. Pure.
 * Missing values read "No data" (never 0). Lines show counts only, never names of people.
 */
import type { FeatureCollection } from 'geojson';
import type { LineLayer, PlaceLayer, PointLayer, PolygonLayer } from '../types.js';
import { LINE_STATUS_LABEL } from './style.js';

export const NO_DATA = 'No data';

export type LayerTableData = {
	columns: string[];
	rows: string[][];
	note?: string;
};

function featureRows(layer: PolygonLayer, fc: FeatureCollection | null) {
	const seen = new Map<string, string>();
	if (fc) {
		for (const f of fc.features) {
			const props = (f.properties ?? {}) as Record<string, unknown>;
			const raw = props[layer.featureIdProperty];
			if (raw == null || raw === '') continue;
			const code = String(raw);
			if (seen.has(code)) continue;
			const label = layer.labelProperty ? props[layer.labelProperty] : null;
			seen.set(code, label == null || label === '' ? code : String(label));
		}
	} else {
		for (const code of Object.keys({ ...layer.fillByCode, ...layer.tooltipByCode })) seen.set(code, code);
	}
	return [...seen.entries()].sort((a, b) => a[1].localeCompare(b[1], 'en-GB'));
}

export function polygonTable(layer: PolygonLayer, fc: FeatureCollection | null): LayerTableData {
	const withValue = layer.tooltipByCode != null;
	const columns = ['Area', 'Code', ...(withValue ? ['Value'] : [])];
	const rows = featureRows(layer, fc).map(([code, name]) => [
		name,
		code,
		...(withValue ? [layer.tooltipByCode?.[code] ?? NO_DATA] : [])
	]);
	return { columns, rows };
}

export function pointTable(layer: PointLayer): LayerTableData {
	const rows = [...layer.points]
		.sort((a, b) => a.label.localeCompare(b.label, 'en-GB'))
		.map((p) => [p.label, p.category.replace(/_/g, ' '), p.detail ?? '']);
	return { columns: ['Name', 'Category', 'Detail'], rows, note: layer.caveat };
}

export function lineTable(layer: LineLayer): LayerTableData {
	const rows = [...layer.lines]
		.sort((a, b) => b.weight - a.weight || a.label.localeCompare(b.label, 'en-GB'))
		.map((l) => [l.label, Number.isFinite(l.weight) ? String(l.weight) : NO_DATA, LINE_STATUS_LABEL[l.status]]);
	return { columns: ['Connection', 'Count', 'Status'], rows };
}

export function layerTable(layer: PlaceLayer, fc: FeatureCollection | null = null): LayerTableData {
	if (layer.kind === 'polygon') return polygonTable(layer, fc);
	if (layer.kind === 'points') return pointTable(layer);
	return lineTable(layer);
}
