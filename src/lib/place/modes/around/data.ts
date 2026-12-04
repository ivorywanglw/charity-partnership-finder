/**
 * Data for the "Around me" mode. Each function is async and typed like the future real API
 * (a Worker endpoint returning places within a radius), so real data can replace the
 * illustrative parts without touching the component.
 *
 * Real today: the focus charity and matched peers from the workspace (registered addresses).
 * Illustrative today: other local charities, community assets and Open Sessions services.
 *
 * Illustrative points come from a fixed 1 km grid seeded by cell, so the same place always has
 * the same fake points: moving the centre or changing the radius reveals or hides points
 * instead of reshuffling them.
 */
import { ILLUSTRATIVE, seeded } from '#lib/place/fake.js';
import type { CharityRef, Provenance } from '#lib/place/types.js';
import {
	GROUP_BY_ID,
	haversineKm,
	TYPE_BY_ID,
	type AroundGroup,
	type AroundItem,
	type LatLng
} from './logic.js';

export type AroundQuery = {
	centre: LatLng;
	radiusKm: number;
	/** Return at most this many items, nearest first. */
	limit?: number;
};

export type AroundResult = {
	/** Items within the radius, nearest first, at most `limit`. */
	items: AroundItem[];
	/** Items within the radius before the limit was applied. */
	total: number;
	truncated: boolean;
	provenance: Provenance[];
};

export type CharitiesResult = AroundResult & {
	/** Workspace charities (focus and peers) with a registered address outside the radius. */
	outsideRadius: number;
	/** Workspace charities with no mappable registered address. */
	unmapped: number;
};

export const DEFAULT_LIMIT = 400;

const today = () => new Date().toISOString().slice(0, 10);

/** Real: Charity Commission register entries the workspace already holds. */
export function registeredAddressProvenance(asOf = today()): Provenance {
	return {
		source_id: 'around:charity-register',
		title: 'Charity register entries (your charity and matched peers)',
		publisher: 'Charity Commission for England and Wales, via OpenCharities',
		source_url: 'https://opencharities.uk',
		licence: 'Open Government Licence v3.0',
		licence_url: 'https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/',
		attribution:
			'Contains public sector information licensed under the Open Government Licence v3.0. Registered postcodes geocoded with postcodes.io.',
		retrieved_at: asOf,
		as_of: asOf,
		resolution: 'postcode centroid',
		method: 'Registered postcode geocoded with postcodes.io',
		evidence_type: 'registered_address'
	};
}

export const ILLUSTRATIVE_LOCAL_CHARITIES: Provenance = {
	...ILLUSTRATIVE,
	source_id: 'illustrative:around-charities',
	title: 'Other local charities (illustrative)',
	method: 'Future source: CharityBase registered addresses within the radius'
};

export const ILLUSTRATIVE_ASSETS: Provenance = {
	...ILLUSTRATIVE,
	source_id: 'illustrative:around-assets',
	title: 'Community assets (illustrative)',
	method:
		'Future sources: Overture Maps Places with OpenStreetMap, NHS ODS, DfE GIAS, Sport England Active Places and NaPTAN'
};

export const ILLUSTRATIVE_SERVICES: Provenance = {
	...ILLUSTRATIVE,
	source_id: 'illustrative:around-open-sessions',
	title: 'Open Referral UK services (illustrative)',
	publisher: 'Open Sessions',
	attribution:
		'Illustrative sessions shaped like Open Referral UK (HSDS-UK 3.0) records from London Sport’s Open Sessions feed. Not real data.',
	method: 'Future source: Open Sessions feed (CC BY 4.0), normalised to Open Referral UK'
};

/* ---------- Illustrative grid ---------- */

const CELL_KM = 1;
const KM_PER_DEG_LAT = 111.32;
/** Fixed for London so the grid never moves. */
const KM_PER_DEG_LNG = 111.32 * Math.cos((51.5 * Math.PI) / 180);

type Density = { type: string; perKm2: number };

/** Points per km², kept low so the demo stays readable. */
const CHARITY_DENSITY: Density[] = [{ type: 'local_charity', perKm2: 2.5 }];

const ASSET_DENSITY: Density[] = [
	{ type: 'school', perKm2: 1.2 },
	{ type: 'gp_practice', perKm2: 0.5 },
	{ type: 'pharmacy', perKm2: 0.7 },
	{ type: 'library', perKm2: 0.15 },
	{ type: 'community_centre', perKm2: 0.35 },
	{ type: 'place_of_worship', perKm2: 1.1 },
	{ type: 'sports_facility', perKm2: 0.5 },
	{ type: 'park_open_space', perKm2: 0.8 },
	{ type: 'food_bank_social_support', perKm2: 0.25 },
	{ type: 'youth_centre', perKm2: 0.15 },
	{ type: 'care_home', perKm2: 0.25 },
	{ type: 'transport_stop', perKm2: 2 }
];

const SERVICE_DENSITY: Density[] = [
	{ type: 'sport_session', perKm2: 0.35 },
	{ type: 'exercise_class', perKm2: 0.3 },
	{ type: 'walking_running', perKm2: 0.15 },
	{ type: 'swimming', perKm2: 0.1 },
	{ type: 'inclusive_activity', perKm2: 0.1 }
];

const ASSET_OPERATORS: Record<string, string[]> = {
	school: ['Sample academy trust', 'Local authority'],
	gp_practice: ['Sample GP partnership'],
	pharmacy: ['Sample pharmacy company'],
	library: ['Local authority', 'Sample community library trust'],
	community_centre: ['Sample community association', 'Local authority'],
	place_of_worship: ['Sample faith community'],
	sports_facility: ['Sample leisure operator', 'Local authority'],
	park_open_space: ['Local authority'],
	food_bank_social_support: ['Sample food bank charity'],
	youth_centre: ['Sample youth organisation', 'Local authority'],
	care_home: ['Sample care provider'],
	transport_stop: ['Sample transport operator']
};

const SERVICE_ORGANISERS = [
	'Sample sports club',
	'Sample leisure operator',
	'Sample community group'
];

function shortCode(key: string): string {
	return Math.floor(seeded(key) * 46656)
		.toString(36)
		.toUpperCase()
		.padStart(3, '0');
}

/**
 * Deterministic fake points within the radius. Each 1 km cell gets floor(λ) points of a type,
 * plus one more with probability frac(λ), where λ = density × cell area.
 */
export function illustrativeGrid(
	q: AroundQuery,
	densities: Density[],
	group: AroundGroup,
	salt: string
): AroundItem[] {
	const { centre, radiusKm } = q;
	if (!(radiusKm > 0)) return [];
	const iMin = Math.floor(((centre.lat - radiusKm / KM_PER_DEG_LAT) * KM_PER_DEG_LAT) / CELL_KM);
	const iMax = Math.floor(((centre.lat + radiusKm / KM_PER_DEG_LAT) * KM_PER_DEG_LAT) / CELL_KM);
	const lngSpan = radiusKm / (111.32 * Math.cos((centre.lat * Math.PI) / 180));
	const jMin = Math.floor(((centre.lng - lngSpan) * KM_PER_DEG_LNG) / CELL_KM);
	const jMax = Math.floor(((centre.lng + lngSpan) * KM_PER_DEG_LNG) / CELL_KM);
	const def = GROUP_BY_ID[group];
	const out: AroundItem[] = [];

	for (let i = iMin; i <= iMax; i++) {
		for (let j = jMin; j <= jMax; j++) {
			for (const d of densities) {
				const cellKey = `${salt}|${d.type}|${i}|${j}`;
				const lambda = d.perKm2 * CELL_KM * CELL_KM;
				const n = Math.floor(lambda) + (seeded(`${cellKey}|n`) < lambda % 1 ? 1 : 0);
				for (let k = 0; k < n; k++) {
					const key = `${cellKey}|${k}`;
					const lat = ((i + seeded(`${key}|y`)) * CELL_KM) / KM_PER_DEG_LAT;
					const lng = ((j + seeded(`${key}|x`)) * CELL_KM) / KM_PER_DEG_LNG;
					const distanceKm = haversineKm(centre, { lat, lng });
					if (distanceKm > radiusKm) continue;
					const label = TYPE_BY_ID[d.type]?.label ?? d.type;
					const code = shortCode(`${key}|code`);
					let operator: string | null = null;
					if (group === 'assets') {
						const ops = ASSET_OPERATORS[d.type] ?? [];
						// About one in six assets has no known operator ("No data").
						operator =
							seeded(`${key}|op?`) < 0.17 || !ops.length
								? null
								: ops[Math.floor(seeded(`${key}|op`) * ops.length)];
					} else if (group === 'services') {
						operator = `${SERVICE_ORGANISERS[Math.floor(seeded(`${key}|op`) * SERVICE_ORGANISERS.length)]} ${shortCode(`${key}|org`)}`;
					}
					out.push({
						id: `${salt}-${d.type}-${i}-${j}-${k}`,
						group,
						type: d.type,
						name: `Sample ${label.toLowerCase()} ${code}`,
						lat,
						lng,
						distanceKm,
						locationKind: def.locationKind,
						operator,
						illustrative: true,
						sourceLabel: group === 'services' ? 'Open Sessions' : ILLUSTRATIVE.publisher
					});
				}
			}
		}
	}
	return out;
}

function nearest<T extends AroundItem>(items: T[], limit: number) {
	const sorted = [...items].sort(
		(a, b) => (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity) || a.id.localeCompare(b.id)
	);
	return { items: sorted.slice(0, limit), total: sorted.length, truncated: sorted.length > limit };
}

function refToItem(ref: CharityRef, type: 'focus' | 'peer', centre: LatLng): AroundItem | null {
	if (typeof ref.lat !== 'number' || typeof ref.lng !== 'number') return null;
	return {
		id: `charity-${ref.id}`,
		group: 'charities',
		type,
		name: ref.name,
		lat: ref.lat,
		lng: ref.lng,
		distanceKm: haversineKm(centre, { lat: ref.lat, lng: ref.lng }),
		locationKind: 'registered_address',
		href: ref.href,
		illustrative: false,
		sourceLabel: 'Charity register'
	};
}

/**
 * Charities with a registered address within the radius: the real focus charity and matched
 * peers from the workspace, plus illustrative other local charities.
 */
export async function fetchCharitiesNear(
	q: AroundQuery,
	known: { focus: CharityRef | null; peers: CharityRef[] }
): Promise<CharitiesResult> {
	const limit = q.limit ?? DEFAULT_LIMIT;
	const real: AroundItem[] = [];
	const seen = new Set<string>();
	let outsideRadius = 0;
	let unmapped = 0;
	const refs: [CharityRef, 'focus' | 'peer'][] = [
		...(known.focus ? ([[known.focus, 'focus']] as [CharityRef, 'focus'][]) : []),
		...known.peers.map((p) => [p, 'peer'] as [CharityRef, 'peer'])
	];
	for (const [ref, type] of refs) {
		if (seen.has(ref.id)) continue;
		seen.add(ref.id);
		const item = refToItem(ref, type, q.centre);
		if (!item) unmapped++;
		else if ((item.distanceKm ?? Infinity) > q.radiusKm) outsideRadius++;
		else real.push(item);
	}
	const fake = illustrativeGrid(q, CHARITY_DENSITY, 'charities', 'around-charity');
	// Real charities always come first; illustrative ones fill the rest of the limit.
	const realSorted = nearest(real, limit);
	const fakeSorted = nearest(fake, Math.max(0, limit - realSorted.items.length));
	return {
		items: [...realSorted.items, ...fakeSorted.items],
		total: real.length + fake.length,
		truncated: realSorted.truncated || fakeSorted.truncated,
		outsideRadius,
		unmapped,
		provenance: [registeredAddressProvenance(), ILLUSTRATIVE_LOCAL_CHARITIES]
	};
}

/** Community assets within the radius (illustrative). */
export async function fetchCommunityAssetsNear(q: AroundQuery): Promise<AroundResult> {
	const all = illustrativeGrid(q, ASSET_DENSITY, 'assets', 'around-asset');
	return { ...nearest(all, q.limit ?? DEFAULT_LIMIT), provenance: [ILLUSTRATIVE_ASSETS] };
}

/** Open Referral UK service locations within the radius, from Open Sessions (illustrative). */
export async function fetchServicesNear(q: AroundQuery): Promise<AroundResult> {
	const all = illustrativeGrid(q, SERVICE_DENSITY, 'services', 'around-service');
	return { ...nearest(all, q.limit ?? DEFAULT_LIMIT), provenance: [ILLUSTRATIVE_SERVICES] };
}
