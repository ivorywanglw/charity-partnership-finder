/**
 * Pure logic for the "Around me" mode: categories, centre and radius, filtering, counting,
 * sorting and building map layers. No Svelte state here, so it is easy to test.
 *
 * Category vocabularies are the real ones: asset types from the community assets export
 * (`real/assets.ts`) and service types from the top-level activity terms of the Open Sessions
 * taxonomy (`real/services.ts`, `taxonomy.json`).
 */
import type { Feature, FeatureCollection, Polygon } from 'geojson';
import {
	ASSET_TYPE_LABELS,
	ASSET_TYPES as REAL_ASSET_TYPES,
	type AssetType
} from '#lib/place/real/assets.js';
import type {
	LegendItem,
	PlaceContext,
	PlaceLayer,
	PointItem,
	PointLayer,
	PolygonLayer,
	Provenance
} from '#lib/place/types.js';

export const OWNER = 'around';
export const RADIUS_PARAM = 'around.radius';
export const DEFAULT_RADIUS_KM = 2;
export const CENTRAL_LONDON = { lat: 51.5074, lng: -0.1278 };

export type LatLng = { lat: number; lng: number };
export type AroundGroup = 'charities' | 'assets' | 'services';
export type LocationKind = 'registered_address' | 'asset_location' | 'service_location';

export type AroundTypeDef = { id: string; group: AroundGroup; label: string; color: string };

export type GroupDef = {
	id: AroundGroup;
	label: string;
	locationKind: LocationKind;
	/** Shown in the panel, in every map popup and in the table. */
	caveat: string;
};

export const REGISTERED_ADDRESS_CAVEAT = 'Registered address, not a service location';

export const GROUPS: GroupDef[] = [
	{
		id: 'charities',
		label: 'Charities',
		locationKind: 'registered_address',
		caveat: REGISTERED_ADDRESS_CAVEAT
	},
	{
		id: 'assets',
		label: 'Community assets',
		locationKind: 'asset_location',
		caveat: 'Shown because it exists here, not because it is available for partnership'
	},
	{
		id: 'services',
		label: 'Services',
		locationKind: 'service_location',
		caveat: 'Service location: where the session is delivered'
	}
];

export const GROUP_BY_ID: Record<AroundGroup, GroupDef> = Object.fromEntries(
	GROUPS.map((g) => [g.id, g])
) as Record<AroundGroup, GroupDef>;

export const CHARITY_TYPES: AroundTypeDef[] = [
	{ id: 'focus', group: 'charities', label: 'Your charity', color: '#c2410c' },
	{ id: 'peer', group: 'charities', label: 'Matched peer', color: '#0f766e' },
	{
		id: 'local_charity',
		group: 'charities',
		label: 'Other charity registered nearby',
		color: '#5b736e'
	},
	{
		id: 'national_charity',
		group: 'charities',
		label: 'National charity registered nearby',
		color: '#94a3b8'
	}
];

/** Hidden until the user ticks them, so national head offices do not drown out local ones. */
export const DEFAULT_HIDDEN_TYPES: readonly string[] = ['national_charity'];

const ASSET_COLORS: Record<AssetType, string> = {
	school: '#1f77b4',
	gp_practice: '#d62728',
	pharmacy: '#e377c2',
	dentist: '#f28e2b',
	hospital_clinic: '#9d174d',
	care_home: '#7f7f7f',
	library: '#17becf',
	community_centre: '#2ca02c',
	place_of_worship: '#8c564b',
	sports_facility: '#9a9b17',
	park_open_space: '#6aa84f',
	food_bank_social_support: '#e6ab02',
	youth_centre: '#5b8def',
	transport_stop: '#393b79',
	other: '#64748b'
};

/** The asset types of the community assets export, with its own labels. */
export const ASSET_TYPES: AroundTypeDef[] = REAL_ASSET_TYPES.map((id) => ({
	id,
	group: 'assets' as const,
	label: ASSET_TYPE_LABELS[id],
	color: ASSET_COLORS[id]
}));

/** Services with no activity term, or one outside the top-level terms below. */
export const OTHER_ACTIVITY = 'activity:other';

/**
 * Top-level activity terms of the Open Sessions taxonomy (physical-activity sessions). A service
 * is filed under the top-level term of its first activity term.
 */
export const SERVICE_TYPES: AroundTypeDef[] = [
	{ id: 'activity:running-walking', label: 'Running and walking', color: '#6d28d9' },
	{ id: 'activity:team-sports', label: 'Team sports', color: '#7c3aed' },
	{ id: 'activity:racket-sports', label: 'Racket sports', color: '#8b5cf6' },
	{ id: 'activity:combat-sports', label: 'Combat sports and martial arts', color: '#5b21b6' },
	{ id: 'activity:fitness', label: 'Fitness and exercise', color: '#a855f7' },
	{ id: 'activity:dance', label: 'Dance', color: '#c026d3' },
	{ id: 'activity:mind-body', label: 'Yoga, Pilates and mind-body', color: '#9333ea' },
	{ id: 'activity:gymnastics', label: 'Gymnastics, cheer and tumbling', color: '#d946ef' },
	{ id: 'activity:athletics', label: 'Athletics', color: '#4c1d95' },
	{ id: 'activity:water-outdoor', label: 'Water and outdoor activities', color: '#6366f1' },
	{ id: 'activity:arts', label: 'Singing, drama and creative', color: '#a21caf' },
	{ id: 'activity:multi-sport', label: 'Multi-sport and general activity', color: '#7e22ce' },
	{ id: OTHER_ACTIVITY, label: 'Other or unclassified activity', color: '#a78bfa' }
].map((t) => ({ ...t, group: 'services' as const }));

export const ALL_TYPES: AroundTypeDef[] = [...CHARITY_TYPES, ...ASSET_TYPES, ...SERVICE_TYPES];
export const TYPE_BY_ID: Record<string, AroundTypeDef> = Object.fromEntries(
	ALL_TYPES.map((t) => [t.id, t])
);

export function typesInGroup(group: AroundGroup): AroundTypeDef[] {
	return ALL_TYPES.filter((t) => t.group === group);
}

/** One place in the Around me view, mapped from a real data row. */
export type AroundItem = {
	id: string;
	group: AroundGroup;
	/** Category id from ALL_TYPES. */
	type: string;
	name: string;
	lat: number;
	lng: number;
	/** Distance from the view centre; null when it cannot be computed. */
	distanceKm: number | null;
	locationKind: LocationKind;
	/**
	 * Who runs a service, kept apart from the service itself. Null means not known ("No data").
	 * Absent when the source has no such field (community assets).
	 */
	operator?: string | null;
	/** Short facts from the source, e.g. "Primary school" or "Weekly, Sat 09:00–10:00". */
	detail?: string | null;
	href?: string;
	/** Short source name for tables, e.g. "Charity register" or "Open Sessions". */
	sourceLabel: string;
};

export type Centre = LatLng & {
	source: 'origin' | 'focus' | 'default';
	/** Short phrase for the panel, e.g. "SE1 7PB" or "Central London". */
	label: string;
};

const hasCoords = (
	p: { lat?: number | null; lng?: number | null } | null | undefined
): p is LatLng =>
	!!p &&
	typeof p.lat === 'number' &&
	typeof p.lng === 'number' &&
	isFinite(p.lat) &&
	isFinite(p.lng);

/** Centre on the searched origin, else the focus charity's registered address, else central London. */
export function resolveCentre(ctx: Pick<PlaceContext, 'origin' | 'focus'>): Centre {
	if (hasCoords(ctx.origin)) {
		return {
			lat: ctx.origin.lat,
			lng: ctx.origin.lng,
			source: 'origin',
			label: ctx.origin.postcode?.trim() || 'your search location'
		};
	}
	if (ctx.focus && hasCoords(ctx.focus)) {
		return {
			lat: ctx.focus.lat,
			lng: ctx.focus.lng,
			source: 'focus',
			label: `${ctx.focus.name} (registered address)`
		};
	}
	return { ...CENTRAL_LONDON, source: 'default', label: 'Central London' };
}

/** URL override first, then the workspace radius, then the default. Always positive. */
export function resolveRadiusKm(param: string | undefined, contextRadiusKm: number | null): number {
	const fromParam = param ? Number(param) : NaN;
	if (isFinite(fromParam) && fromParam > 0) return fromParam;
	if (contextRadiusKm != null && isFinite(contextRadiusKm) && contextRadiusKm > 0)
		return contextRadiusKm;
	return DEFAULT_RADIUS_KM;
}

export type RadiusOption = { km: number; label: string; fromWorkspace: boolean };

const PRESET_RADII = [0.5, 1, 2, 5];

/** Radius chips: a few presets plus the workspace radius (marked), sorted ascending. */
export function radiusOptions(contextRadiusKm: number | null): RadiusOption[] {
	const opts: RadiusOption[] = PRESET_RADII.map((km) => ({
		km,
		label: formatKm(km),
		fromWorkspace: false
	}));
	if (contextRadiusKm != null && isFinite(contextRadiusKm) && contextRadiusKm > 0) {
		const match = opts.find((o) => Math.abs(o.km - contextRadiusKm) < 0.05);
		if (match) match.fromWorkspace = true;
		else opts.push({ km: contextRadiusKm, label: formatKm(contextRadiusKm), fromWorkspace: true });
	}
	return opts.sort((a, b) => a.km - b.km);
}

export function haversineKm(a: LatLng, b: LatLng): number {
	const R = 6371.0088;
	const toRad = (d: number) => (d * Math.PI) / 180;
	const dLat = toRad(b.lat - a.lat);
	const dLng = toRad(b.lng - a.lng);
	const s =
		Math.sin(dLat / 2) ** 2 +
		Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
	return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}

/** "0.4 km", "12 km", "<0.1 km"; missing shows "No data" (never 0). */
export function formatKm(km: number | null | undefined): string {
	if (km == null || !isFinite(km)) return 'No data';
	if (km < 0.1) return '<0.1 km';
	if (km < 10) return `${Number(km.toFixed(1))} km`;
	return `${Math.round(km)} km`;
}

/** "Latest income £16,759"; not reported shows "No data", and a reported 0 stays £0. */
export function formatIncome(income: number | null | undefined): string {
	if (income == null || !isFinite(income)) return 'Latest income: No data';
	return `Latest income £${Math.round(income).toLocaleString('en-GB')}`;
}

export type AroundFilters = {
	groups: Record<AroundGroup, boolean>;
	hiddenTypes: readonly string[];
	text: string;
};

function matchesText(item: AroundItem, needle: string): boolean {
	if (!needle) return true;
	const hay = [
		item.name,
		TYPE_BY_ID[item.type]?.label ?? item.type,
		item.operator ?? '',
		item.detail ?? '',
		item.sourceLabel
	]
		.join(' ')
		.toLowerCase();
	return needle
		.toLowerCase()
		.split(/\s+/)
		.filter(Boolean)
		.every((w) => hay.includes(w));
}

/** Items that pass the text filter only (used for per-type counts next to each checkbox). */
export function filterByText(items: AroundItem[], text: string): AroundItem[] {
	const needle = text.trim();
	return needle ? items.filter((i) => matchesText(i, needle)) : items;
}

/** Items that pass every filter: group on, type not hidden, text match. */
export function filterItems(items: AroundItem[], f: AroundFilters): AroundItem[] {
	return filterByText(items, f.text).filter(
		(i) => f.groups[i.group] && !f.hiddenTypes.includes(i.type)
	);
}

/** Count per type id. Every known type is present (0 when none), so zero is explicit. */
export function countByType(items: AroundItem[]): Record<string, number> {
	const out: Record<string, number> = Object.fromEntries(ALL_TYPES.map((t) => [t.id, 0]));
	for (const i of items) out[i.type] = (out[i.type] ?? 0) + 1;
	return out;
}

export type SortKey = 'name' | 'type' | 'distance' | 'source';
export type SortDir = 'asc' | 'desc';

/** Sort a copy. Missing distances always sort last, whatever the direction. */
export function sortItems(items: AroundItem[], key: SortKey, dir: SortDir): AroundItem[] {
	const sign = dir === 'asc' ? 1 : -1;
	const text = (i: AroundItem) =>
		key === 'name'
			? i.name
			: key === 'type'
				? (TYPE_BY_ID[i.type]?.label ?? i.type)
				: i.sourceLabel;
	return [...items].sort((a, b) => {
		if (key === 'distance') {
			if (a.distanceKm == null && b.distanceKm == null) return a.name.localeCompare(b.name);
			if (a.distanceKm == null) return 1;
			if (b.distanceKm == null) return -1;
			return sign * (a.distanceKm - b.distanceKm) || a.name.localeCompare(b.name);
		}
		return (
			sign * text(a).localeCompare(text(b), 'en-GB') ||
			(a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity)
		);
	});
}

/** Approximate circle as a GeoJSON polygon (for drawing the search radius). */
export function circlePolygon(
	centre: LatLng,
	radiusKm: number,
	steps = 64
): FeatureCollection<Polygon> {
	const ring: [number, number][] = [];
	const latKm = 111.32;
	const lngKm = 111.32 * Math.cos((centre.lat * Math.PI) / 180);
	for (let i = 0; i <= steps; i++) {
		const a = (i / steps) * Math.PI * 2;
		ring.push([
			centre.lng + (radiusKm / lngKm) * Math.sin(a),
			centre.lat + (radiusKm / latKm) * Math.cos(a)
		]);
	}
	const feature: Feature<Polygon> = {
		type: 'Feature',
		properties: { code: 'around-radius', name: `Within ${formatKm(radiusKm)}` },
		geometry: { type: 'Polygon', coordinates: [ring] }
	};
	return { type: 'FeatureCollection', features: [feature] };
}

export const RADIUS_PROVENANCE: Provenance = {
	source_id: 'around:radius',
	title: 'Search radius',
	publisher: 'Steward Kit',
	source_url: '',
	licence: 'n/a',
	attribution: 'Circle drawn around the centre of this view.',
	retrieved_at: '2026-12-04',
	as_of: '2026-12-04',
	resolution: 'computed',
	method: 'Great-circle distance from the centre',
	evidence_type: 'reference_geography'
};

/** Most points one map layer draws (nearest first). The table always lists every row. */
export const MAP_POINT_LIMIT = 2000;

export type LayerInput = {
	centre: LatLng;
	radiusKm: number;
	/** Already filtered items to draw. */
	items: AroundItem[];
	provenance: {
		/** Your charity and matched peers (the workspace's register lookups). */
		registered: Provenance | Provenance[];
		/** Other charities registered nearby (the register export). */
		nearbyCharities: Provenance | Provenance[];
		assets: Provenance | Provenance[];
		services: Provenance | Provenance[];
	};
	/** Most points per layer, nearest first. Defaults to MAP_POINT_LIMIT. */
	maxPointsPerLayer?: number;
};

function legendFor(items: AroundItem[]): LegendItem[] {
	const present = new Set(items.map((i) => i.type));
	return ALL_TYPES.filter((t) => present.has(t.id)).map((t) => ({
		label: t.label,
		swatch: 'point',
		color: t.color
	}));
}

function colorsFor(group: AroundGroup): Record<string, string> {
	return Object.fromEntries(typesInGroup(group).map((t) => [t.id, t.color]));
}

function toPoint(i: AroundItem): PointItem {
	const kind = TYPE_BY_ID[i.type]?.label ?? i.type;
	const parts = [kind, formatKm(i.distanceKm)];
	if (i.detail) parts.push(i.detail);
	if (i.operator !== undefined) parts.push(`Run by: ${i.operator ?? 'No data'}`);
	parts.push(i.sourceLabel);
	return {
		id: `around:${i.id}`,
		lat: i.lat,
		lng: i.lng,
		label: i.name,
		category: i.type,
		detail: parts.join(' · '),
		href: i.href
	};
}

/** The `max` nearest items (missing distances last); the input itself when it already fits. */
export function nearestItems(items: AroundItem[], max: number): AroundItem[] {
	if (items.length <= max) return items;
	return sortItems(items, 'distance', 'asc').slice(0, Math.max(0, max));
}

const nf = new Intl.NumberFormat('en-GB');

function pointLayer(
	id: string,
	title: string,
	order: number,
	items: AroundItem[],
	group: AroundGroup,
	provenance: Provenance | Provenance[],
	max: number
): PointLayer {
	const drawn = nearestItems(items, max);
	return {
		id,
		title:
			drawn.length < items.length
				? `${title} (nearest ${nf.format(drawn.length)} of ${nf.format(items.length)})`
				: title,
		kind: 'points',
		order,
		points: drawn.map(toPoint),
		cluster: true,
		colorByCategory: colorsFor(group),
		caveat: GROUP_BY_ID[group].caveat,
		legend: legendFor(drawn),
		provenance,
		illustrative: false
	};
}

const WORKSPACE_TYPES = new Set(['focus', 'peer']);

/**
 * Map layers for the current view: the search radius, your charity and matched peers, other
 * charities registered nearby, community assets and Open Sessions services. Empty groups publish
 * no layer. Each point layer draws at most `maxPointsPerLayer` nearest points, except your charity
 * and matched peers, which are always drawn.
 */
export function buildLayers(input: LayerInput): PlaceLayer[] {
	const { items, provenance } = input;
	const max = input.maxPointsPerLayer ?? MAP_POINT_LIMIT;
	const layers: PlaceLayer[] = [];

	const radius: PolygonLayer = {
		id: 'around:radius',
		title: `Search radius (${formatKm(input.radiusKm)})`,
		kind: 'polygon',
		order: 15,
		data: circlePolygon(input.centre, input.radiusKm),
		featureIdProperty: 'code',
		labelProperty: 'name',
		style: {
			color: '#0f766e',
			weight: 1.5,
			dash: '4 4',
			fill_color: '#0f766e',
			fill_opacity: 0.03
		},
		legend: [{ label: 'Search radius', swatch: 'outline', color: '#0f766e' }],
		provenance: RADIUS_PROVENANCE,
		illustrative: false
	};
	layers.push(radius);

	const charities = items.filter((i) => i.group === 'charities');
	const workspace = charities.filter((i) => WORKSPACE_TYPES.has(i.type));
	const nearby = charities.filter((i) => !WORKSPACE_TYPES.has(i.type));
	const assets = items.filter((i) => i.group === 'assets');
	const services = items.filter((i) => i.group === 'services');

	if (assets.length)
		layers.push(
			pointLayer('around:assets', 'Community assets', 40, assets, 'assets', provenance.assets, max)
		);
	if (services.length)
		layers.push(
			pointLayer(
				'around:services',
				'Services (Open Sessions)',
				42,
				services,
				'services',
				provenance.services,
				max
			)
		);
	if (nearby.length)
		layers.push(
			pointLayer(
				'around:charities-local',
				'Other charities registered nearby',
				43,
				nearby,
				'charities',
				provenance.nearbyCharities,
				max
			)
		);
	if (workspace.length)
		layers.push(
			pointLayer(
				'around:charities',
				'Your charity and matched peers',
				45,
				workspace,
				'charities',
				provenance.registered,
				Infinity
			)
		);

	return layers;
}
