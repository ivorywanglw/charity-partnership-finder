/**
 * Place profile data from the real static exports (no API):
 * - activity tags: UK-CAT tags on the charity's register profile (modelled by UK-CAT);
 * - declared areas: the self-declared area of operation on the register (named London boroughs,
 *   Throughout London, national), plus the registered address borough, which is never a service
 *   location;
 * - services: Open Sessions organisations matched to the charity by website or name. The match is
 *   inferred, so every result carries its method and confidence.
 *
 * Every function takes an optional `fetchFn` (pass SvelteKit's `fetch` in load functions).
 */
import { LONDON_BOROUGHS } from '../../boroughs.js';
import {
	getCharityProfile,
	listUkcatCategories,
	provenance as charitiesProvenance,
	type CharityProfile
} from '../../real/charities.js';
import {
	getServicesByOrganisation,
	normaliseOrganisationName,
	normaliseWebsite,
	provenance as servicesProvenance,
	type OrganisationMatch,
	type Service as OpenSessionsService
} from '../../real/services.js';
import type { CharityRef, Provenance } from '../../types.js';
import {
	groupActivityTags,
	type ActivityGroup,
	type ActivityTag,
	type AreaRef,
	type DeclaredAreas,
	type PlaceProfile,
	type RegisteredAddress,
	type Service,
	type ServiceMatch,
	type Sourced
} from './profile.js';

export type { PlaceProfile } from './profile.js';

type Fetch = typeof fetch;

/** A workspace charity. `website`, when the workspace has it, gives the strongest service match. */
export type ProfileCharity = CharityRef & { website?: string | null };

export const SERVICES_SOURCE = 'Open Sessions';

/** Provenance `source_id` prefixes in the charities export, one per part of the profile. */
export const SOURCE_PREFIX = {
	tags: 'ukcat-',
	areas: 'ccew-register-',
	registered: 'ccew-registered-address-'
} as const;

const BOROUGHS = new Map(LONDON_BOROUGHS.map((b) => [b.code, b.name]));

/** Directories without an open licence. The export never includes them; this is a second guard. */
const EXCLUDED_DIRECTORIES = /connectedkingston|hounslowconnect/i;

/** Registered charity number from `number`, or from a `GB-CHC-<number>` workspace id. */
export function charityNumber(charity: Pick<CharityRef, 'id' | 'number'>): string | null {
	const n = charity.number?.trim();
	if (n && /^\d+$/.test(n)) return n;
	const m = /^GB-CHC-(\d+)$/i.exec(charity.id?.trim() ?? '');
	return m ? m[1] : null;
}

function borough(code: string | null | undefined): AreaRef | null {
	if (!code) return null;
	const name = BOROUGHS.get(code);
	return name ? { code, name } : null;
}

/** Entries whose source_id starts with `prefix`; every entry when none does (never an empty note). */
export function pickProvenance(all: Provenance[], prefix: string): Provenance[] {
	const picked = all.filter((p) => p.source_id.startsWith(prefix));
	return picked.length ? picked : all;
}

function loadProfile(charity: CharityRef, fetchFn: Fetch): Promise<CharityProfile | null> {
	const n = charityNumber(charity);
	return n ? getCharityProfile(n, fetchFn) : Promise.resolve(null);
}

// ---------------------------------------------------------------- pure mappers

/** UK-CAT tags, or null when the charity is not in the London register export. */
export function tagsFromProfile(p: CharityProfile | null): ActivityTag[] | null {
	if (!p) return null;
	return p.ukcat.map(({ code, tag }) => ({ code, label: tag }));
}

/**
 * Declared areas, or null when the charity is not in the export or lists no area of operation at
 * all. A charity that lists only areas outside London gets an empty, non-national declaration.
 */
export function areasFromProfile(p: CharityProfile | null): DeclaredAreas | null {
	if (!p) return null;
	if (p.areas.length === 0 && p.throughout_london === null && p.national === null) return null;
	const named = new Set(p.areas);
	return {
		throughoutLondon: p.throughout_london === true,
		national: p.national === true,
		boroughs: LONDON_BOROUGHS.filter((b) => named.has(b.code)).map(({ code, name }) => ({
			code,
			name
		}))
	};
}

/** Registered address borough, or null when the charity is not in the export. */
export function registeredFromProfile(p: CharityProfile | null): RegisteredAddress | null {
	if (!p) return null;
	return { kind: 'registered_address', borough: borough(p.registered_borough) };
}

function toService(s: OpenSessionsService): Service {
	return {
		id: s.service_id,
		name: s.name,
		venue: { kind: 'service_location', borough: borough(s.borough_code), lat: s.lat, lng: s.lng },
		schedule: s.schedule_summary,
		source: SERVICES_SOURCE,
		url: s.url
	};
}

const orgKey = (m: Pick<OrganisationMatch, 'organisation_name' | 'organisation_website'>) =>
	`${normaliseOrganisationName(m.organisation_name)}|${normaliseWebsite(m.organisation_website)}`;

/**
 * Merge matcher results (one list per query) into one list per organisation, keeping the best
 * method for each, best matches first. Sessions from excluded directories are dropped.
 */
export function mergeMatches(lists: OrganisationMatch[][]): ServiceMatch[] {
	const best = new Map<string, OrganisationMatch>();
	for (const list of lists) {
		for (const m of list) {
			const key = orgKey(m);
			const seen = best.get(key);
			if (!seen || m.confidence > seen.confidence) best.set(key, m);
		}
	}
	const out: ServiceMatch[] = [];
	for (const m of best.values()) {
		const services = m.services
			.filter((s) => !EXCLUDED_DIRECTORIES.test(`${s.service_id} ${s.url ?? ''}`))
			.map(toService)
			.sort((a, b) => (a.name ?? '').localeCompare(b.name ?? '') || a.id.localeCompare(b.id));
		if (!services.length) continue;
		out.push({
			organisationName: m.organisation_name,
			organisationWebsite: m.organisation_website,
			method: m.method,
			confidence: m.confidence,
			inferred: true,
			services
		});
	}
	return out.sort(
		(a, b) =>
			b.confidence - a.confidence ||
			(a.organisationName ?? '').localeCompare(b.organisationName ?? '') ||
			(a.organisationWebsite ?? '').localeCompare(b.organisationWebsite ?? '')
	);
}

// ---------------------------------------------------------------- loaders

/** UK-CAT activity tags for a charity. */
export async function getActivityTags(
	charity: CharityRef,
	fetchFn: Fetch = fetch
): Promise<Sourced<ActivityGroup[]>> {
	const [p, prov, categories] = await Promise.all([
		loadProfile(charity, fetchFn),
		charitiesProvenance(fetchFn),
		// Names only label a group whose top-level tag is missing; the code is an honest fallback.
		listUkcatCategories(fetchFn).catch(() => [])
	]);
	const tags = tagsFromProfile(p);
	const names = Object.fromEntries(categories.map((c) => [c.code, c.name]));
	return {
		value: tags && groupActivityTags(tags, names),
		provenance: pickProvenance(prov, SOURCE_PREFIX.tags)
	};
}

/** Areas of operation the charity declares (named boroughs, Throughout London, or national). */
export async function getAreasOfOperation(
	charity: CharityRef,
	fetchFn: Fetch = fetch
): Promise<Sourced<DeclaredAreas>> {
	const [p, prov] = await Promise.all([
		loadProfile(charity, fetchFn),
		charitiesProvenance(fetchFn)
	]);
	return { value: areasFromProfile(p), provenance: pickProvenance(prov, SOURCE_PREFIX.areas) };
}

/** Borough of the charity's registered address (never a service location). */
export async function getRegisteredAddress(
	charity: CharityRef,
	fetchFn: Fetch = fetch
): Promise<Sourced<RegisteredAddress>> {
	const [p, prov] = await Promise.all([
		loadProfile(charity, fetchFn),
		charitiesProvenance(fetchFn)
	]);
	return {
		value: registeredFromProfile(p),
		provenance: pickProvenance(prov, SOURCE_PREFIX.registered)
	};
}

/**
 * Open Sessions services run by organisations that look like this charity: matched on the
 * workspace website when there is one, and on the workspace and register names. Inferred.
 */
export async function getServices(
	charity: ProfileCharity,
	fetchFn: Fetch = fetch
): Promise<Sourced<ServiceMatch[]>> {
	const [p, prov] = await Promise.all([loadProfile(charity, fetchFn), servicesProvenance(fetchFn)]);
	const website = charity.website?.trim() || null;
	const names = [charity.name, p?.name].filter((n): n is string => !!n?.trim());
	const distinct = [...new Map(names.map((n) => [normaliseOrganisationName(n), n])).values()];
	const queries = distinct.length
		? distinct.map((name, i) => ({ name, website: i === 0 ? website : null }))
		: website
			? [{ website }]
			: [];
	const lists = await Promise.all(queries.map((q) => getServicesByOrganisation(q, fetchFn)));
	return { value: mergeMatches(lists), provenance: [...prov] };
}

/** Everything the "Where they work" section shows, loaded together. */
export async function getPlaceProfile(
	charity: ProfileCharity,
	fetchFn: Fetch = fetch
): Promise<PlaceProfile> {
	const [tags, areas, registered, services] = await Promise.all([
		getActivityTags(charity, fetchFn),
		getAreasOfOperation(charity, fetchFn),
		getRegisteredAddress(charity, fetchFn),
		getServices(charity, fetchFn)
	]);
	return { tags, areas, registered, services };
}
