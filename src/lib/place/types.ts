/**
 * Place frontend contract. Shared by the map shell (PeerMap layers, Place panel) and every
 * mode, detail section, about section and tool. Change only by agreement: other code depends on it.
 */
import type { FeatureCollection } from 'geojson';
import type { Component } from 'svelte';

export type EvidenceType =
	| 'administrative_count'
	| 'survey_estimate'
	| 'modelled_estimate'
	| 'composite_index'
	| 'reference_geography'
	| 'directory_listing'
	| 'registered_address'
	| 'illustrative';

/** Where a layer, table or figure came from. Matches the pipeline's published-layer manifest. */
export type Provenance = {
	source_id: string;
	title: string;
	publisher: string;
	source_url: string;
	licence: string;
	licence_url?: string;
	attribution: string;
	retrieved_at: string;
	as_of: string;
	period?: string;
	resolution: string;
	method?: string;
	evidence_type: EvidenceType;
	suppression?: string;
};

export type AreaLevel = 'borough' | 'ward' | 'msoa' | 'lsoa';

export type LegendItem = {
	label: string;
	swatch: 'outline' | 'fill' | 'point' | 'line';
	color: string;
};

export type LayerStyle = {
	color?: string;
	weight?: number;
	fill_color?: string;
	fill_opacity?: number;
	radius?: number;
	dash?: string;
};

type LayerBase = {
	/** Unique across all owners. Prefix with the owner id, e.g. `needs:choropleth`. */
	id: string;
	title: string;
	/** Lower draws first (underneath). Boundaries 10, choropleths 20, points 40, lines 50. */
	order?: number;
	legend?: LegendItem[];
	provenance: Provenance | Provenance[];
	/** True while the layer shows illustrative (fake) data. The shell shows a visible badge. */
	illustrative?: boolean;
};

/** Polygons from a GeoJSON URL or inline data, optionally coloured per feature code. */
export type PolygonLayer = LayerBase & {
	kind: 'polygon';
	url?: string;
	data?: FeatureCollection;
	featureIdProperty: string;
	labelProperty?: string;
	level?: AreaLevel;
	style: LayerStyle;
	/** Fill colour per feature code (choropleth). Codes not present use style.fill_color. */
	fillByCode?: Record<string, string>;
	/** Extra tooltip line per feature code, e.g. "65+: 14.2% (3,210 of 22,600)". */
	tooltipByCode?: Record<string, string>;
	/** Clicking a feature sets `place.selectedArea` when true. */
	selectable?: boolean;
};

export type PointItem = {
	id: string;
	lat: number;
	lng: number;
	label: string;
	category: string;
	detail?: string;
	href?: string;
};

export type PointLayer = LayerBase & {
	kind: 'points';
	points: PointItem[];
	cluster?: boolean;
	colorByCategory?: Record<string, string>;
	/** Text shown in every popup, e.g. "Registered address, not a service location". */
	caveat?: string;
};

export type LineItem = {
	id: string;
	from: [number, number];
	to: [number, number];
	/** Drawn thickness scales with weight (e.g. shared-trustee count). */
	weight: number;
	label: string;
	status: 'documented' | 'calculated' | 'inferred';
};

export type LineLayer = LayerBase & {
	kind: 'lines';
	lines: LineItem[];
	color?: string;
};

export type PlaceLayer = PolygonLayer | PointLayer | LineLayer;

/** What the workspace already knows, published by the shell for modes and sections to use. */
export type CharityRef = {
	id: string;
	name: string;
	number: string;
	lat?: number | null;
	lng?: number | null;
	postcode?: string | null;
	href?: string;
	purpose?: string;
};

export type PlaceContext = {
	focus: CharityRef | null;
	peers: CharityRef[];
	origin: { lat: number; lng: number; postcode?: string | null } | null;
	purpose: string;
	radiusKm: number | null;
};

export type SelectedArea = { code: string; name: string; level: AreaLevel };

/** A Place panel mode (Around me, Needs vs provision, Expansion candidates). */
export type PlaceMode = {
	id: string;
	label: string;
	description: string;
	order: number;
	load: () => Promise<{ default: Component }>;
};

/** A section added to a charity's detail view in the workspace. */
export type DetailSection = {
	id: string;
	label: string;
	order: number;
	load: () => Promise<{ default: Component<{ charity: CharityRef }> }>;
};

/** A section added to the workspace About view (e.g. Place data sources and licences). */
export type AboutSection = {
	id: string;
	label: string;
	order: number;
	load: () => Promise<{ default: Component }>;
};

/** A tool shown at the top of the Place panel, across modes (e.g. ask a question, explain this area). */
export type PlaceTool = {
	id: string;
	label: string;
	order: number;
	load: () => Promise<{ default: Component }>;
};
