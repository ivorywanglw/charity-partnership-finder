/** Build the shared PlaceContext from what the workspace page already loaded. Pure. */
import type { CharityRef, PlaceContext } from '../types.js';

/** Structural shape of the workspace's focus charity and peer matches. */
export type CharityLike = {
	id: string;
	name: string;
	number: string;
	lat?: number | null;
	lng?: number | null;
	postcode?: string | null;
	href?: string | null;
	purpose?: string | null;
	description?: string | null;
};

export type WorkspaceSnapshot = {
	focus: CharityLike | null | undefined;
	peers: CharityLike[] | null | undefined;
	origin: { lat: number; lng: number; postcode?: string | null } | null | undefined;
	/** The purpose text the user searched for. */
	query?: string | null;
	/** Search radius as the workspace stores it (miles); null when there is no search. */
	radiusMiles?: number | null;
};

const KM_PER_MILE = 1.609344;

function finite(n: number | null | undefined): number | null {
	return typeof n === 'number' && Number.isFinite(n) ? n : null;
}

export function toCharityRef(c: CharityLike): CharityRef {
	const ref: CharityRef = {
		id: c.id,
		name: c.name,
		number: c.number,
		lat: finite(c.lat),
		lng: finite(c.lng),
		postcode: c.postcode ?? null
	};
	if (c.href) ref.href = c.href;
	const purpose = c.purpose ?? c.description;
	if (purpose) ref.purpose = purpose;
	return ref;
}

export function buildPlaceContext(input: WorkspaceSnapshot): PlaceContext {
	const origin =
		input.origin && finite(input.origin.lat) != null && finite(input.origin.lng) != null
			? { lat: input.origin.lat, lng: input.origin.lng, postcode: input.origin.postcode ?? null }
			: null;
	const radius = finite(input.radiusMiles);
	return {
		focus: input.focus ? toCharityRef(input.focus) : null,
		peers: (input.peers ?? []).map(toCharityRef),
		origin,
		purpose: (input.query ?? '').trim(),
		radiusKm: radius == null ? null : Math.round(radius * KM_PER_MILE * 10) / 10
	};
}
