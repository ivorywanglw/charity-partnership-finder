/**
 * Place profile model and pure helpers. data.ts fills these types from the real static data
 * (Charity Commission register, UK-CAT, Open Sessions); the helpers turn them into text, table
 * rows and the "Show areas on map" layer.
 */
import { LONDON_BOROUGHS } from '../../boroughs.js';
import { polygonLayerFromManifest, type LayerManifestEntry } from '../../manifest.js';
import type { LegendItem, PolygonLayer, Provenance } from '../../types.js';

/** Owner id for place.setLayers / place.clearLayers. */
export const OWNER = 'place-profile';
export const AREAS_LAYER_ID = `${OWNER}:areas`;
/** Published manifest entry whose geometry the areas layer reuses. */
export const BOROUGH_BOUNDARY_ID = 'london-boroughs-2021';
export const NO_DATA = 'No data';
export const REGISTERED_ADDRESS_LABEL = 'Registered address, not a service location';
export const INFERRED_LABEL = 'Inferred match';

/** Borough named in the declaration. */
export const DECLARED_COLOR = '#0f766e';
/** Borough covered only by a Throughout London or national declaration. */
export const WIDE_COLOR = '#5eead4';
export const NOT_DECLARED_COLOR = '#e2e8f0';

/** A value from one source. `value: null` means the source has no data (not the same as empty). */
export type Sourced<T> = {
	value: T | null;
	provenance: Provenance | Provenance[];
};

/** A UK Charity Activity Tag (UK-CAT). Two-letter codes are top-level categories. */
export type ActivityTag = { code: string; label: string };

/** A UK-CAT top-level category with the more specific tags under it. */
export type ActivityGroup = { code: string; label: string; tags: ActivityTag[] };

export type AreaRef = { code: string; name: string };

/** Areas of operation a charity declares on the register (self-declared). */
export type DeclaredAreas = {
	throughoutLondon: boolean;
	/** Operates throughout England (and Wales). */
	national: boolean;
	/** London boroughs named in the declaration (ONS LAD 2021 codes). */
	boroughs: AreaRef[];
};

/** Where the register says the charity is based. Never a service location. */
export type RegisteredAddress = {
	kind: 'registered_address';
	/** London borough of the registered address postcode; null when outside London or unresolved. */
	borough: AreaRef | null;
};

/** How an Open Sessions organisation was matched to the charity (see real/services.ts). */
export type MatchMethod = 'website' | 'name_exact' | 'name_contains' | 'name_tokens';

/** One session at its venue, as listed by Open Sessions. */
export type Service = {
	id: string;
	/** Null when the listing gives no name. */
	name: string | null;
	/** The session venue (a service location, not a registered address). */
	venue: {
		kind: 'service_location';
		/** Borough containing the venue; null when the listing has no location. */
		borough: AreaRef | null;
		lat: number | null;
		lng: number | null;
	};
	/** E.g. "Weekly, Sat 09:00–10:00". Null when the listing gives no schedule. */
	schedule: string | null;
	/** Publisher of the listing, e.g. "Open Sessions". */
	source: string;
	url: string | null;
};

/** Services run by an Open Sessions organisation that looks like this charity. Always inferred. */
export type ServiceMatch = {
	organisationName: string | null;
	organisationWebsite: string | null;
	method: MatchMethod;
	/** 0–1, from the matcher: website 0.95, exact name 0.9, containment 0.6, shared words ≤ 0.5. */
	confidence: number;
	inferred: true;
	services: Service[];
};

export type PlaceProfile = {
	/** UK-CAT tags grouped by top-level category. An empty list means no tag matched. */
	tags: Sourced<ActivityGroup[]>;
	areas: Sourced<DeclaredAreas>;
	registered: Sourced<RegisteredAddress>;
	services: Sourced<ServiceMatch[]>;
};

// ---------------------------------------------------------------- activity tags

/**
 * Group tags under their two-letter UK-CAT category, in code order. The category label is the
 * charity's own top-level tag, else `categoryNames[code]`, else the code itself.
 */
export function groupActivityTags(
	tags: ActivityTag[],
	categoryNames: Record<string, string> = {}
): ActivityGroup[] {
	const groups = new Map<string, ActivityGroup>();
	const sorted = [...tags].sort((a, b) => (a.code < b.code ? -1 : a.code > b.code ? 1 : 0));
	for (const tag of sorted) {
		const code = tag.code.slice(0, 2);
		let g = groups.get(code);
		if (!g) {
			g = { code, label: categoryNames[code] ?? code, tags: [] };
			groups.set(code, g);
		}
		if (tag.code === code) g.label = tag.label;
		else g.tags.push(tag);
	}
	return [...groups.values()];
}

// ---------------------------------------------------------------- declared areas

const BOROUGH_CODES = new Set(LONDON_BOROUGHS.map((b) => b.code));

/** Why a borough counts as declared: named, or covered by a wider declaration. */
export type AreaBasis = 'named' | 'throughout_london' | 'national';

/** Basis for one borough, or null when the declaration does not cover it. Named wins. */
export function areaBasis(areas: DeclaredAreas, code: string): AreaBasis | null {
	if (!BOROUGH_CODES.has(code)) return null;
	if (areas.boroughs.some((b) => b.code === code)) return 'named';
	if (areas.throughoutLondon) return 'throughout_london';
	if (areas.national) return 'national';
	return null;
}

/** London borough codes the declaration covers. Throughout London and national cover all 33. */
export function declaredBoroughCodes(areas: DeclaredAreas): Set<string> {
	return new Set(LONDON_BOROUGHS.map((b) => b.code).filter((c) => areaBasis(areas, c) !== null));
}

/** London borough codes the declaration names explicitly. */
export function namedBoroughCodes(areas: DeclaredAreas): Set<string> {
	return new Set(areas.boroughs.map((b) => b.code).filter((c) => BOROUGH_CODES.has(c)));
}

export const BASIS_LABEL: Record<AreaBasis, string> = {
	named: 'Named',
	throughout_london: 'Throughout London',
	national: 'National'
};

const BASIS_TOOLTIP: Record<AreaBasis, string> = {
	named: 'Named in the declared area of operation',
	throughout_london: 'Covered by a Throughout London declaration',
	national: 'Covered by a national declaration'
};

export type AreaRow = { code: string; name: string; declared: boolean; basis: AreaBasis | null };

/** One row per London borough: the same data the map layer draws, for the table view. */
export function areaRows(areas: DeclaredAreas): AreaRow[] {
	return LONDON_BOROUGHS.map((b) => {
		const basis = areaBasis(areas, b.code);
		return { code: b.code, name: b.name, declared: basis !== null, basis };
	});
}

/** Numerator and denominator for "Covers n of 33 London boroughs", plus how many are named. */
export function coverage(areas: DeclaredAreas): { declared: number; named: number; total: number } {
	return {
		declared: declaredBoroughCodes(areas).size,
		named: namedBoroughCodes(areas).size,
		total: LONDON_BOROUGHS.length
	};
}

/** Polygon layer on the borough boundaries: named boroughs dark, wider declarations light. */
export function buildAreasLayer(
	areas: DeclaredAreas,
	boundary: LayerManifestEntry,
	options: { provenance: Provenance | Provenance[]; title?: string }
): PolygonLayer {
	const fillByCode: Record<string, string> = {};
	const tooltipByCode: Record<string, string> = {};
	let wide = false;
	for (const b of LONDON_BOROUGHS) {
		const basis = areaBasis(areas, b.code);
		if (basis === 'named') fillByCode[b.code] = DECLARED_COLOR;
		else if (basis) {
			fillByCode[b.code] = WIDE_COLOR;
			wide = true;
		}
		tooltipByCode[b.code] = basis ? BASIS_TOOLTIP[basis] : 'Not declared';
	}
	const legend: LegendItem[] = [
		{ label: 'Named in declared area of operation', swatch: 'fill', color: DECLARED_COLOR }
	];
	if (wide) {
		legend.push({
			label: areas.throughoutLondon
				? 'Covered by Throughout London declaration'
				: 'Covered by national declaration',
			swatch: 'fill',
			color: WIDE_COLOR
		});
	}
	legend.push({ label: 'Not declared', swatch: 'fill', color: NOT_DECLARED_COLOR });
	const own = Array.isArray(options.provenance) ? options.provenance : [options.provenance];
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
		legend,
		provenance: [...own, boundary.provenance],
		selectable: false
	});
}

// ---------------------------------------------------------------- services

const METHOD_LABEL: Record<MatchMethod, string> = {
	website: 'same website',
	name_exact: 'same name',
	name_contains: 'one name contains the other',
	name_tokens: 'shared words in the name'
};

/** How the match was made, in plain words. */
export function matchMethodLabel(method: MatchMethod): string {
	return METHOD_LABEL[method];
}

/** "High", "Medium" or "Low" for the matcher's 0–1 confidence. */
export function confidenceLabel(confidence: number): 'High' | 'Medium' | 'Low' {
	if (confidence >= 0.9) return 'High';
	if (confidence >= 0.6) return 'Medium';
	return 'Low';
}

/** Schedule text, or "No data" when the listing gives none. */
export function scheduleText(schedule: string | null | undefined): string {
	return schedule?.trim() ? schedule.trim() : NO_DATA;
}

/** Stable key for a matched organisation. */
export function matchKey(
	m: Pick<ServiceMatch, 'organisationName' | 'organisationWebsite'>
): string {
	return `${m.organisationName ?? ''}|${m.organisationWebsite ?? ''}`;
}
