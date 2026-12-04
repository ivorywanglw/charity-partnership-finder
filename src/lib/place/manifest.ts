/** Shape of a pipeline-published layer manifest entry (src/lib/place/published/layers/*.json). */
import type { LegendItem, LayerStyle, PolygonLayer, Provenance } from './types.js';

export type LayerManifestEntry = {
	id: string;
	title: string;
	description?: string;
	kind: 'polygon' | 'points' | 'lines';
	schema: string;
	url: string;
	bytes: number;
	sha256: string;
	feature_count: number;
	public: boolean;
	order: number;
	default_visible: boolean;
	min_zoom: number;
	max_zoom: number;
	modes: string[];
	feature_id_property: string;
	label_property: string;
	style: LayerStyle;
	legend: LegendItem[];
	constants?: Record<string, string>;
	provenance: Provenance;
};

/** Turn a published polygon manifest entry into a map layer. */
export function polygonLayerFromManifest(entry: LayerManifestEntry, extra: Partial<PolygonLayer> = {}): PolygonLayer {
	return {
		id: entry.id,
		title: entry.title,
		kind: 'polygon',
		url: entry.url,
		featureIdProperty: entry.feature_id_property,
		labelProperty: entry.label_property,
		level: (entry.constants?.geography_type as PolygonLayer['level']) ?? undefined,
		style: entry.style,
		legend: entry.legend,
		provenance: entry.provenance,
		order: entry.order,
		...extra
	};
}
