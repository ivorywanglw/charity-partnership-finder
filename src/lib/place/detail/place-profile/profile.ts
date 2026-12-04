/**
 * Place profile model and pure helpers. The types are the shape data.ts returns today
 * (illustrative) and the real API should return later; the helpers turn them into text,
 * table rows and the "Show areas on map" layer.
 */
import { LONDON_BOROUGHS } from '../../boroughs.js';
import { polygonLayerFromManifest, type LayerManifestEntry } from '../../manifest.js';
import type { PolygonLayer, Provenance } from '../../types.js';

/** Owner id for place.setLayers / place.clearLayers. */
export const OWNER = 'place-profile';
export const AREAS_LAYER_ID = `${OWNER}:areas`;
/** Published manifest entry whose geometry the areas layer reuses. */
export const BOROUGH_BOUNDARY_ID = 'london-boroughs-2021';
export const NO_DATA = 'No data';
export const REGISTERED_ADDRESS_LABEL = 'Registered address, not a service location';

export const DECLARED_COLOR = '#0f766e';
export const NOT_DECLARED_COLOR = '#e2e8f0';

/** A value from one source. `value: null` means the source has no data (not the same as empty). */
export type Sourced<T> = {
	value: T | null;
	provenance: Provenance;
	illustrative: boolean;
};

/** A UK Charity Activity Tag (UK-CAT). */
export type ActivityTag = { code: string; label: string };

export type AreaRef = { code: string; name: string };

/** Areas of operation a charity declares on the register. */
export type DeclaredAreas = {
	throughoutLondon: boolean;
	/** Operates throughout England and Wales (or wider). */
	national: boolean;
	/** Named London boroughs (ONS LAD 2021 codes). */
	boroughs: AreaRef[];
};

export type Weekday = 'MO' | 'TU' | 'WE' | 'TH' | 'FR' | 'SA' | 'SU';

/** One regular schedule entry (Open Referral UK `regular_schedule`, weekly frequency). */
export type ScheduleRule = {
	byday: Weekday[];
	/** 'HH:MM' local time. */
	opens_at?: string | null;
	closes_at?: string | null;
	/** Repeats every n weeks. Missing or 1 means every week. */
	interval?: number | null;
	description?: string | null;
};

/** Where a service happens. A registered address is never presented as a service location. */
export type ServiceLocation =
	| {
			kind: 'service_location';
			name: string;
			address: string | null;
			postcode: string | null;
			lat?: number | null;
			lng?: number | null;
	  }
	| {
			kind: 'registered_address';
			address: string | null;
			postcode: string | null;
	  };

/** A service listing in the shape of Open Referral UK. */
export type Service = {
	id: string;
	name: string;
	description: string | null;
	/** Null when the listing gives no location. */
	location: ServiceLocation | null;
	/** Null when the listing gives no schedule. */
	schedule: ScheduleRule[] | null;
	/** Publisher of the listing, e.g. "Open Sessions". */
	source: string;
	url?: string | null;
};

export type PlaceProfile = {
	tags: Sourced<ActivityTag[]>;
	areas: Sourced<DeclaredAreas>;
	services: Sourced<Service[]>;
};

const DAY_ORDER: Weekday[] = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'];
const DAY_PLURAL: Record<Weekday, string> = {
	MO: 'Mondays',
	TU: 'Tuesdays',
	WE: 'Wednesdays',
	TH: 'Thursdays',
	FR: 'Fridays',
	SA: 'Saturdays',
	SU: 'Sundays'
};

/** "a", "a and b", "a, b and c". */
export function listJoin(items: string[]): string {
	if (items.length <= 1) return items[0] ?? '';
	return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

/** One schedule entry as text, e.g. "Tuesdays and Thursdays, 10:00–12:00". Empty when it says nothing. */
export function summariseRule(rule: ScheduleRule): string {
	const days = DAY_ORDER.filter((d) => rule.byday.includes(d)).map((d) => DAY_PLURAL[d]);
	const interval = rule.interval && rule.interval > 1 ? ` every ${rule.interval} weeks` : '';
	const when = days.length ? `${listJoin(days)}${interval}` : '';
	const time =
		rule.opens_at && rule.closes_at
			? `${rule.opens_at}–${rule.closes_at}`
			: rule.opens_at
				? `from ${rule.opens_at}`
				: '';
	const text = [when, time].filter(Boolean).join(', ');
	if (text) return text.charAt(0).toUpperCase() + text.slice(1);
	return rule.description?.trim() ?? '';
}

/** A whole schedule as text. "No data" when there is no schedule or it says nothing. */
export function summariseSchedule(rules: ScheduleRule[] | null | undefined): string {
	const parts = (rules ?? []).map(summariseRule).filter(Boolean);
	return parts.length ? parts.join('; ') : NO_DATA;
}

/** London borough codes the declaration covers. Throughout London and national cover all 33. */
export function declaredBoroughCodes(areas: DeclaredAreas): Set<string> {
	if (areas.throughoutLondon || areas.national) return new Set(LONDON_BOROUGHS.map((b) => b.code));
	const known = new Set(LONDON_BOROUGHS.map((b) => b.code));
	return new Set(areas.boroughs.map((b) => b.code).filter((c) => known.has(c)));
}

export type AreaRow = { code: string; name: string; declared: boolean };

/** One row per London borough: the same data the map layer draws, for the table view. */
export function areaRows(areas: DeclaredAreas): AreaRow[] {
	const codes = declaredBoroughCodes(areas);
	return LONDON_BOROUGHS.map((b) => ({ code: b.code, name: b.name, declared: codes.has(b.code) }));
}

/** Numerator and denominator for "Covers n of 33 London boroughs". */
export function coverage(areas: DeclaredAreas): { declared: number; total: number } {
	return { declared: declaredBoroughCodes(areas).size, total: LONDON_BOROUGHS.length };
}

/** Polygon layer on the borough boundaries that fills the declared boroughs. */
export function buildAreasLayer(
	areas: DeclaredAreas,
	boundary: LayerManifestEntry,
	options: { provenance: Provenance; illustrative: boolean; title?: string }
): PolygonLayer {
	const codes = declaredBoroughCodes(areas);
	const fillByCode: Record<string, string> = {};
	const tooltipByCode: Record<string, string> = {};
	for (const b of LONDON_BOROUGHS) {
		const declared = codes.has(b.code);
		if (declared) fillByCode[b.code] = DECLARED_COLOR;
		tooltipByCode[b.code] = declared ? 'Declared area of operation' : 'Not declared';
	}
	return polygonLayerFromManifest(boundary, {
		id: AREAS_LAYER_ID,
		title: options.title ?? 'Declared areas of operation',
		order: 20,
		level: 'borough',
		style: {
			color: DECLARED_COLOR,
			weight: 1.2,
			fill_color: NOT_DECLARED_COLOR,
			fill_opacity: 0.45
		},
		fillByCode,
		tooltipByCode,
		legend: [
			{ label: 'Declared area of operation', swatch: 'fill', color: DECLARED_COLOR },
			{ label: 'Not declared', swatch: 'fill', color: NOT_DECLARED_COLOR }
		],
		provenance: [options.provenance, boundary.provenance],
		illustrative: options.illustrative,
		selectable: false
	});
}
