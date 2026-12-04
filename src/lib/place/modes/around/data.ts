/**
 * Data for the "Around me" mode, all real, read through the static Place loaders in
 * `#lib/place/real/`:
 *
 * - Charities: your charity and matched peers from the workspace, plus every other charity whose
 *   registered address (postcode centroid, Charity Commission register) is within the radius.
 *   A registered address is never a service location.
 * - Community assets: the community assets export (registers plus Overture Maps and OpenStreetMap).
 * - Services: Open Sessions sessions at their venue (Open Referral UK feed, CC BY 4.0).
 *
 * Every function takes an optional `fetchFn` (SvelteKit's `fetch` in a load function, or a fake in
 * tests); the loaders cache files in memory, so changing the radius does not refetch.
 */
import {
	ASSET_SOURCE_LABELS,
	ASSET_SOURCE_PROVENANCE,
	ASSET_TYPE_LABELS,
	getAssetsNear,
	provenance as assetsProvenance,
	type AssetNear
} from '#lib/place/real/assets.js';
import {
	getCharitiesNear,
	getCharityProfile,
	provenance as charitiesProvenance,
	type CharityNear
} from '#lib/place/real/charities.js';
import {
	getServicesNear,
	listTaxonomy,
	provenance as servicesProvenance,
	type ServiceNear,
	type TaxonomyTerm
} from '#lib/place/real/services.js';
import type { CharityRef, Provenance } from '#lib/place/types.js';
import {
	formatIncome,
	haversineKm,
	OTHER_ACTIVITY,
	SERVICE_TYPES,
	typesInGroup,
	type AroundGroup,
	type AroundItem,
	type LatLng
} from './logic.js';

export type AroundQuery = {
	centre: LatLng;
	radiusKm: number;
	/** Return at most this many items, nearest first. Defaults to DEFAULT_LIMIT. */
	limit?: number;
};

export type AroundResult = {
	/** Items within the radius, nearest first, at most `limit`. */
	items: AroundItem[];
	/** Items within the radius before the limit was applied. */
	total: number;
	truncated: boolean;
	/** Items per type within the radius, before the limit. Every type of the group is present (0 when none). */
	countsByType: Record<string, number>;
	provenance: Provenance[];
};

export type CharitiesResult = AroundResult & {
	/** Workspace charities (focus and peers) with a registered address outside the radius. */
	outsideRadius: number;
	/** Workspace charities with no mappable registered address. */
	unmapped: number;
	/** Source behind your charity and matched peers. Empty when the workspace has none. */
	workspaceProvenance: Provenance[];
	/** Sources behind the other charities registered nearby. */
	nearbyProvenance: Provenance[];
};

/**
 * Safety cap per group. Within the preset radii (up to 5 km) every London row fits; a very large
 * workspace radius in central London can exceed it, and the result then says it is truncated.
 */
export const DEFAULT_LIMIT = 20000;

type FetchFn = typeof fetch;

const today = () => new Date().toISOString().slice(0, 10);

/** Charity Commission register entries the workspace already holds (your charity and peers). */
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

/** Public register page for a charity number (the same site the workspace links to). */
export function registerHref(number: string): string {
	return `https://opencharities.uk/ew/${encodeURIComponent(number)}`;
}

/** Registered charity number of a workspace charity (`CharityRef.number`, else a `GB-CHC-<n>` id). */
export function charityNumber(ref: Pick<CharityRef, 'id' | 'number'>): string | null {
	const n = String(ref.number ?? '').trim();
	if (/^\d+$/.test(n) && Number(n) > 0) return String(Number(n));
	const m = /^GB-CHC-(\d+)$/i.exec(String(ref.id ?? '').trim());
	return m && Number(m[1]) > 0 ? String(Number(m[1])) : null;
}

/* ---------- helpers ---------- */

function nearest(items: AroundItem[], limit: number) {
	const sorted = [...items].sort(
		(a, b) => (a.distanceKm ?? Infinity) - (b.distanceKm ?? Infinity) || a.id.localeCompare(b.id)
	);
	const max = Math.max(0, limit);
	return { items: sorted.slice(0, max), total: sorted.length, truncated: sorted.length > max };
}

function countsFor(group: AroundGroup, items: AroundItem[]): Record<string, number> {
	const out: Record<string, number> = Object.fromEntries(typesInGroup(group).map((t) => [t.id, 0]));
	for (const i of items) out[i.type] = (out[i.type] ?? 0) + 1;
	return out;
}

/** Keep `wanted` entries (or all when none match) with each source id once. */
function pick(all: Provenance[], wanted: (p: Provenance) => boolean): Provenance[] {
	const chosen = all.filter(wanted);
	const seen = new Set<string>();
	return (chosen.length ? chosen : all).filter((p) => {
		if (seen.has(p.source_id)) return false;
		seen.add(p.source_id);
		return true;
	});
}

const hasCoords = (p: { lat?: number | null; lng?: number | null }): p is LatLng =>
	typeof p.lat === 'number' &&
	typeof p.lng === 'number' &&
	Number.isFinite(p.lat) &&
	Number.isFinite(p.lng);

/* ---------- charities ---------- */

function nearbyCharityItem(c: CharityNear): AroundItem {
	return {
		id: `register-${c.number}`,
		group: 'charities',
		// national_flag null means no area of operation listed: not known to be national.
		type: c.national_flag === true ? 'national_charity' : 'local_charity',
		name: c.name,
		lat: c.lat,
		lng: c.lng,
		distanceKm: c.distance_km,
		locationKind: 'registered_address',
		detail: formatIncome(c.income),
		href: registerHref(c.number),
		sourceLabel: 'Charity register'
	};
}

/**
 * Charities with a registered address within the radius: your charity and matched peers from
 * the workspace first, then every other charity registered nearby (register export). A workspace
 * charity without coordinates is located from the register export when it is a London charity.
 */
export async function fetchCharitiesNear(
	q: AroundQuery,
	known: { focus: CharityRef | null; peers: CharityRef[] },
	fetchFn?: FetchFn
): Promise<CharitiesResult> {
	const limit = q.limit ?? DEFAULT_LIMIT;
	const [near, allProvenance] = await Promise.all([
		getCharitiesNear(q.centre.lat, q.centre.lng, q.radiusKm, fetchFn),
		charitiesProvenance(fetchFn)
	]);
	const nearByNumber = new Map(near.map((c) => [c.number, c]));

	const refs: { ref: CharityRef; type: 'focus' | 'peer'; number: string | null }[] = [];
	const seen = new Set<string>();
	for (const [ref, type] of [
		...(known.focus ? [[known.focus, 'focus'] as const] : []),
		...known.peers.map((p) => [p, 'peer'] as const)
	]) {
		const number = charityNumber(ref);
		const key = number ? `n:${number}` : `id:${ref.id}`;
		if (seen.has(key) || seen.has(`id:${ref.id}`)) continue;
		seen.add(key);
		seen.add(`id:${ref.id}`);
		refs.push({ ref, type, number });
	}

	const located = await Promise.all(
		refs.map(async ({ ref, number }): Promise<LatLng | null> => {
			if (hasCoords(ref)) return { lat: ref.lat, lng: ref.lng };
			const hit = number ? nearByNumber.get(number) : undefined;
			if (hit) return { lat: hit.lat, lng: hit.lng };
			if (!number) return null;
			try {
				const profile = await getCharityProfile(number, fetchFn);
				return profile && hasCoords(profile) ? { lat: profile.lat, lng: profile.lng } : null;
			} catch {
				return null;
			}
		})
	);

	const workspace: AroundItem[] = [];
	const workspaceNumbers = new Set<string>();
	let outsideRadius = 0;
	let unmapped = 0;
	refs.forEach(({ ref, type, number }, i) => {
		if (number) workspaceNumbers.add(number);
		const at = located[i];
		if (!at) {
			unmapped++;
			return;
		}
		const distanceKm = haversineKm(q.centre, at);
		if (distanceKm > q.radiusKm) {
			outsideRadius++;
			return;
		}
		const row = number ? nearByNumber.get(number) : undefined;
		workspace.push({
			id: `charity-${ref.id}`,
			group: 'charities',
			type,
			name: ref.name,
			lat: at.lat,
			lng: at.lng,
			distanceKm,
			locationKind: 'registered_address',
			detail: row ? formatIncome(row.income) : null,
			href: ref.href ?? (number ? registerHref(number) : undefined),
			sourceLabel: 'Charity register'
		});
	});

	// Your charity and peers are shown once, as themselves, never again as "other" charities.
	const nearby = near.filter((c) => !workspaceNumbers.has(c.number)).map(nearbyCharityItem);

	// Workspace charities always come first; the nearby ones fill the rest of the limit.
	const ws = nearest(workspace, limit);
	const rest = nearest(nearby, limit - ws.items.length);

	const workspaceProvenance = refs.length ? [registeredAddressProvenance()] : [];
	const nearbyProvenance = pick(allProvenance, (p) => p.source_id.startsWith('ccew-register'));
	return {
		items: [...ws.items, ...rest.items],
		total: workspace.length + nearby.length,
		truncated: ws.truncated || rest.truncated,
		countsByType: countsFor('charities', [...workspace, ...nearby]),
		outsideRadius,
		unmapped,
		workspaceProvenance,
		nearbyProvenance,
		provenance: pick([...workspaceProvenance, ...nearbyProvenance], () => true)
	};
}

/* ---------- community assets ---------- */

function assetItem(a: AssetNear): AroundItem {
	const label = ASSET_TYPE_LABELS[a.type];
	return {
		id: `asset-${a.id}`,
		group: 'assets',
		type: a.type,
		name: a.name ?? `${a.subtype ?? label} (no name listed)`,
		lat: a.lat,
		lng: a.lng,
		distanceKm: a.distanceKm,
		locationKind: 'asset_location',
		// The export has no operator field, so `operator` is left out rather than shown as unknown.
		detail: a.name ? a.subtype : null,
		sourceLabel: ASSET_SOURCE_LABELS[a.source]
	};
}

/** Community assets within the radius (schools, GP practices, libraries, parks, stops and more). */
export async function fetchCommunityAssetsNear(
	q: AroundQuery,
	fetchFn?: FetchFn
): Promise<AroundResult> {
	const [rows, allProvenance] = await Promise.all([
		getAssetsNear(q.centre.lat, q.centre.lng, q.radiusKm, null, fetchFn),
		assetsProvenance(fetchFn)
	]);
	const items = rows.map(assetItem);
	// Only the sources behind the rows shown; every listing source when there are none.
	const used = new Set(rows.flatMap((a) => ASSET_SOURCE_PROVENANCE[a.source] ?? []));
	const provenance = pick(allProvenance, (p) =>
		used.size ? used.has(p.source_id) : p.evidence_type !== 'reference_geography'
	);
	return {
		...nearest(items, q.limit ?? DEFAULT_LIMIT),
		countsByType: countsFor('assets', items),
		provenance
	};
}

/* ---------- services ---------- */

const SERVICE_TYPE_IDS = new Set(SERVICE_TYPES.map((t) => t.id));
/** Unlicensed directories that must never be shown, whatever a future export contains. */
const EXCLUDED_DIRECTORY = /connected[\s_-]*kingston|hounslow[\s_-]*connect/i;

/** Top-level service type for a service's taxonomy terms (first activity term wins). */
export function serviceTypeOf(terms: readonly string[], taxonomy: readonly TaxonomyTerm[]): string {
	const activity = terms.find((t) => t.startsWith('activity:'));
	if (!activity) return OTHER_ACTIVITY;
	const parent = new Map(taxonomy.map((t) => [t.id, t.parent_id]));
	let root = activity;
	for (let depth = 0; depth < 10; depth++) {
		const up = parent.get(root);
		if (!up) break;
		root = up;
	}
	return SERVICE_TYPE_IDS.has(root) ? root : OTHER_ACTIVITY;
}

function serviceItem(
	s: ServiceNear & LatLng,
	taxonomy: readonly TaxonomyTerm[],
	termName: Map<string, string>
): AroundItem {
	const type = serviceTypeOf(s.taxonomy_terms, taxonomy);
	const typeLabel = SERVICE_TYPES.find((t) => t.id === type)?.label;
	const activities = s.taxonomy_terms
		.filter((t) => t.startsWith('activity:'))
		.map((t) => termName.get(t))
		.filter((t): t is string => !!t && t !== typeLabel);
	const audiences = s.taxonomy_terms
		.filter((t) => t.startsWith('audience:'))
		.map((t) => termName.get(t))
		.filter((t): t is string => !!t);
	const detail = [
		activities.join(', '),
		s.schedule_summary ?? '',
		audiences.length ? `For: ${audiences.join(', ')}` : ''
	]
		.filter(Boolean)
		.join(' · ');
	return {
		id: `service-${s.service_id}`,
		group: 'services',
		type,
		name: s.name ?? 'Unnamed session',
		lat: s.lat,
		lng: s.lng,
		distanceKm: s.distance_km,
		locationKind: 'service_location',
		// Null when the source hides it (it may be a person's name): shown as "No data".
		operator: s.organisation_name,
		detail: detail || null,
		href: s.url ?? undefined,
		sourceLabel: 'Open Sessions'
	};
}

/** Open Sessions physical-activity sessions whose venue is within the radius. */
export async function fetchServicesNear(q: AroundQuery, fetchFn?: FetchFn): Promise<AroundResult> {
	const [rows, taxonomy, allProvenance] = await Promise.all([
		getServicesNear(q.centre.lat, q.centre.lng, q.radiusKm, null, fetchFn),
		// Without the taxonomy, services still show, filed under "Other or unclassified activity".
		listTaxonomy(fetchFn).catch((): TaxonomyTerm[] => []),
		servicesProvenance(fetchFn)
	]);
	const termName = new Map(taxonomy.map((t) => [t.id, t.term]));
	const items = rows
		.filter((s): s is ServiceNear & LatLng => s.lat !== null && s.lng !== null)
		.filter((s) => !EXCLUDED_DIRECTORY.test(`${s.service_id} ${s.url ?? ''}`))
		.map((s) => serviceItem(s, taxonomy, termName));
	return {
		...nearest(items, q.limit ?? DEFAULT_LIMIT),
		countsByType: countsFor('services', items),
		provenance: pick(allProvenance, (p) => p.evidence_type !== 'reference_geography')
	};
}
