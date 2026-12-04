/**
 * Pure logic for the "Around me" mode: categories, centre and radius, filtering, counting,
 * sorting and building map layers. No Svelte state here, so it is easy to test.
 */
import type { Feature, FeatureCollection, Polygon } from 'geojson';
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
	{ id: 'local_charity', group: 'charities', label: 'Other local charity', color: '#5b736e' }
];

export const ASSET_TYPES: AroundTypeDef[] = [
	{ id: 'school', group: 'assets', label: 'School', color: '#1f77b4' },
	{ id: 'gp_practice', group: 'assets', label: 'GP practice', color: '#d62728' },
	{ id: 'pharmacy', group: 'assets', label: 'Pharmacy', color: '#e377c2' },
	{ id: 'library', group: 'assets', label: 'Library', color: '#17becf' },
	{ id: 'community_centre', group: 'assets', label: 'Community centre', color: '#2ca02c' },
	{ id: 'place_of_worship', group: 'assets', label: 'Place of worship', color: '#8c564b' },
	{ id: 'sports_facility', group: 'assets', label: 'Sports facility', color: '#9a9b17' },
	{ id: 'park_open_space', group: 'assets', label: 'Park or open space', color: '#6aa84f' },
	{
		id: 'food_bank_social_support',
		group: 'assets',
		label: 'Food bank or social support',
		color: '#e6ab02'
	},
	{ id: 'youth_centre', group: 'assets', label: 'Youth centre', color: '#5b8def' },
	{ id: 'care_home', group: 'assets', label: 'Care home', color: '#7f7f7f' },
	{ id: 'transport_stop', group: 'assets', label: 'Transport stop', color: '#393b79' }
];

/** Service kinds in London Sport's Open Sessions feed (physical-activity sessions). */
export const SERVICE_TYPES: AroundTypeDef[] = [
	{ id: 'sport_session', group: 'services', label: 'Sport session', color: '#6d28d9' },
	{ id: 'exercise_class', group: 'services', label: 'Exercise class', color: '#7c3aed' },
	{ id: 'walking_running', group: 'services', label: 'Walking or running group', color: '#8b5cf6' },
	{ id: 'swimming', group: 'services', label: 'Swimming session', color: '#5b21b6' },
	{
		id: 'inclusive_activity',
		group: 'services',
		label: 'Inclusive or adapted activity',
		color: '#a855f7'
	}
];

export const ALL_TYPES: AroundTypeDef[] = [...CHARITY_TYPES, ...ASSET_TYPES, ...SERVICE_TYPES];
export const TYPE_BY_ID: Record<string, AroundTypeDef> = Object.fromEntries(
	ALL_TYPES.map((t) => [t.id, t])
);

export function typesInGroup(group: AroundGroup): AroundTypeDef[] {
	return ALL_TYPES.filter((t) => t.group === group);
}

/** One place in the Around me view. Shaped so a real API response can map onto it directly. */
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
	/** Who runs an asset or service, kept apart from the asset itself. Null means not known. */
	operator?: string | null;
	href?: string;
	illustrative: boolean;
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

export type AroundFilters = {
	groups: Record<AroundGroup, boolean>;
	hiddenTypes: string[];
	text: string;
};

function matchesText(item: AroundItem, needle: string): boolean {
	if (!needle) return true;
	const hay = [
		item.name,
		TYPE_BY_ID[item.type]?.label ?? item.type,
		item.operator ?? '',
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

export type LayerInput = {
	centre: LatLng;
	radiusKm: number;
	/** Already filtered items to draw. */
	items: AroundItem[];
	provenance: {
		registered: Provenance;
		localCharities: Provenance;
		assets: Provenance;
		services: Provenance;
	};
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
	if (i.group !== 'charities') parts.push(`Run by: ${i.operator ?? 'No data'}`);
	if (i.illustrative) parts.push('Illustrative, not real');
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

function pointLayer(
	id: string,
	title: string,
	order: number,
	items: AroundItem[],
	group: AroundGroup,
	provenance: Provenance,
	illustrative: boolean
): PointLayer {
	return {
		id,
		title,
		kind: 'points',
		order,
		points: items.map(toPoint),
		cluster: true,
		colorByCategory: colorsFor(group),
		caveat: GROUP_BY_ID[group].caveat,
		legend: legendFor(items),
		provenance,
		illustrative
	};
}

/**
 * Map layers for the current view: the search radius, real registered addresses (focus and
 * peers), illustrative local charities, illustrative assets and illustrative services.
 * Empty groups publish no layer.
 */
export function buildLayers(input: LayerInput): PlaceLayer[] {
	const { items, provenance } = input;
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

	const realCharities = items.filter((i) => i.group === 'charities' && !i.illustrative);
	const fakeCharities = items.filter((i) => i.group === 'charities' && i.illustrative);
	const assets = items.filter((i) => i.group === 'assets');
	const services = items.filter((i) => i.group === 'services');

	if (assets.length)
		layers.push(
			pointLayer('around:assets', 'Community assets', 40, assets, 'assets', provenance.assets, true)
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
				true
			)
		);
	if (fakeCharities.length)
		layers.push(
			pointLayer(
				'around:charities-local',
				'Other local charities',
				43,
				fakeCharities,
				'charities',
				provenance.localCharities,
				true
			)
		);
	if (realCharities.length)
		layers.push(
			pointLayer(
				'around:charities',
				'Your charity and matched peers',
				45,
				realCharities,
				'charities',
				provenance.registered,
				false
			)
		);

	return layers;
}
