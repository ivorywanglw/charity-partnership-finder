/**
 * Draw a possible partnership on the Place map: a line between the two charities plus both points.
 * Each end is an Open Sessions service location when one is known, otherwise the centre of a
 * borough the charity declares. A registered address is never used.
 */
import { LONDON_BOROUGHS } from '#lib/place/boroughs.js';
import { place } from '#lib/place/state.svelte.js';
import type { CharityRef, LineItem, LineLayer, PointLayer, Provenance } from '#lib/place/types.js';
import { getCharityProfile } from '#lib/place/real/charities.js';
import { provenance as servicesProvenance } from '#lib/place/real/services.js';
import { declaredBoroughs, nearbyServices } from './inputs.js';

export const COLLABORATE_OWNER = 'collaborate';

type Fetch = typeof fetch;
type Pair = Pick<CharityRef, 'name' | 'number'>;

export type PairAnchor = {
	lat: number;
	lng: number;
	kind: 'service_location' | 'borough_centroid';
	label: string;
};

const COLOR = { service_location: '#115e59', borough_centroid: '#5b736e' } as const;

/** Where to draw one charity: a matched Open Sessions venue, else a declared borough's centre, else null. */
export async function pairAnchor(charity: Pair, fetchFn: Fetch = fetch): Promise<PairAnchor | null> {
	const services = await nearbyServices(charity, fetchFn).catch(() => null);
	const venue = services?.services.find((s) => s.lat !== null && s.lng !== null);
	if (venue && venue.lat !== null && venue.lng !== null)
		return {
			lat: venue.lat,
			lng: venue.lng,
			kind: 'service_location',
			label: `${charity.name}: ${venue.name ?? 'listed service'} (Open Sessions, matched by ${services!.method === 'website' ? 'website' : 'name'})`
		};
	const profile = await getCharityProfile(charity.number, fetchFn).catch(() => null);
	if (!profile) return null;
	const { codes, throughoutLondon } = declaredBoroughs(profile);
	// Throughout London names no single borough to draw at.
	const code = throughoutLondon ? null : codes[0];
	const b = LONDON_BOROUGHS.find((x) => x.code === code);
	return b
		? { lat: b.lat, lng: b.lng, kind: 'borough_centroid', label: `${charity.name}: centre of ${b.name} (declared area)` }
		: null;
}

export type ShowPairResult =
	| { published: true; from: PairAnchor; to: PairAnchor }
	| { published: false; reason: string };

/**
 * Publish the pair as `collaborate` layers. `status` is the relationship status the caller has
 * evidence for (inferred is drawn dashed); `weight` scales the line, e.g. a shared-trustee count.
 */
export async function showPairOnMap(
	focus: Pair,
	partner: Pair,
	opts: { fetchFn?: Fetch; status?: LineItem['status']; weight?: number } = {}
): Promise<ShowPairResult> {
	const { fetchFn = fetch, status = 'calculated', weight = 1 } = opts;
	const [from, to] = await Promise.all([pairAnchor(focus, fetchFn), pairAnchor(partner, fetchFn)]);
	const missing = [!from ? focus.name : null, !to ? partner.name : null].filter(Boolean);
	if (!from || !to)
		return { published: false, reason: `No service location or declared London borough for ${missing.join(' or ')}.` };

	let provenance: Provenance[] = [];
	try {
		provenance = await servicesProvenance(fetchFn);
	} catch {
		/* drawn without provenance details if the file is unavailable */
	}
	const prov = provenance;
	const line: LineLayer = {
		kind: 'lines',
		id: 'collaborate:pair-line',
		title: 'Possible partnership',
		order: 50,
		provenance: prov,
		color: '#0f766e',
		legend: [{ label: `Possible partnership (${status}${status === 'inferred' ? ', dashed' : ''})`, swatch: 'line', color: '#0f766e' }],
		lines: [
			{
				id: `collaborate:${focus.number}-${partner.number}`,
				from: [from.lat, from.lng],
				to: [to.lat, to.lng],
				weight,
				label: `${focus.name} ↔ ${partner.name}`,
				status
			}
		]
	};
	const points: PointLayer = {
		kind: 'points',
		id: 'collaborate:pair-points',
		title: 'Partnership ends',
		order: 40,
		provenance: prov,
		caveat: 'Open Sessions service location, or the centre of a declared borough when none is known. Never a registered address.',
		colorByCategory: COLOR,
		legend: [
			{ label: 'Service location (Open Sessions)', swatch: 'point', color: COLOR.service_location },
			{ label: 'Centre of a declared borough', swatch: 'point', color: COLOR.borough_centroid }
		],
		points: [
			{ id: 'collaborate:focus', lat: from.lat, lng: from.lng, label: from.label, category: from.kind },
			{ id: 'collaborate:partner', lat: to.lat, lng: to.lng, label: to.label, category: to.kind }
		]
	};
	place.setLayers(COLLABORATE_OWNER, [line, points]);
	return { published: true, from, to };
}

/** Remove the pair layers (call on unmount or when the pair changes). */
export function clearPairOnMap(): void {
	place.clearLayers(COLLABORATE_OWNER);
}
