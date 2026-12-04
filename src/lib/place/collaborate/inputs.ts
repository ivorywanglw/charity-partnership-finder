/**
 * Place inputs for partnership matching, from REAL static data (src/lib/place/real/*).
 *
 * This module computes inputs only, never a score. The Collaborate tab's matcher
 * (src/lib/collaborate/match.ts) owns the criteria, weights and score; it can use:
 * - `communityNeed()` for its "Community needs alignment" criterion (a 0 / 0.5 / 1 level, or
 *   `level: null` with a reason when the data cannot support one);
 * - the evidence providers below for its "why" chips, each fact with a status and provenance.
 *
 * Rules: declared operating areas only (registered addresses are never treated as where a charity
 * works); shared trustees are counts only, never names or IDs; services come from Open Sessions
 * only (the loader already leaves out Kingston and Hounslow council listings).
 */
import { LONDON_BOROUGHS } from '#lib/place/boroughs.js';
import type { CharityRef, Provenance } from '#lib/place/types.js';
import {
	getCharityProfile,
	provenance as charitiesProvenance,
	type CharityProfile,
	type SharedTrusteeMethod
} from '#lib/place/real/charities.js';
import { areaStatus, getIndicator, type AreaValueStatus, type IndicatorData } from '#lib/place/real/indicators.js';
import {
	commonFunders as loadCommonFunders,
	provenance as fundersProvenance,
	type FunderWindow
} from '#lib/place/real/funders.js';
import {
	distanceKm,
	getServicesByOrganisation,
	provenance as servicesProvenance,
	type OrganisationMatchMethod
} from '#lib/place/real/services.js';
import { NEED_INDICATORS, rowsForUkcat } from './need-indicators.js';

type Fetch = typeof fetch;
type Pair = Pick<CharityRef, 'name' | 'number'>;

/** Compatible with `Level` in src/lib/collaborate/match.ts. */
export type NeedLevel = 0 | 0.5 | 1;
export type Tercile = 'top' | 'middle' | 'bottom';

const BOROUGH_NAME = new Map(LONDON_BOROUGHS.map((b) => [b.code, b.name]));
const LONDON_CODES = new Set(BOROUGH_NAME.keys());
const boroughName = (code: string) => BOROUGH_NAME.get(code) ?? code;

const uniqueBySource = (list: Provenance[]) =>
	[...new Map(list.map((p) => [p.source_id, p])).values()];

// ------------------------------------------------------------------ declared boroughs

/**
 * London boroughs a charity declares in its area of operation. "Throughout London" covers every
 * borough. The registered address is never used.
 */
export function declaredBoroughs(profile: CharityProfile): { codes: string[]; throughoutLondon: boolean } {
	const throughoutLondon = profile.throughout_london === true;
	const codes = throughoutLondon ? [...LONDON_CODES] : profile.areas.filter((c) => LONDON_CODES.has(c));
	return { codes: [...new Set(codes)].sort(), throughoutLondon };
}

function shared(a: CharityProfile, b: CharityProfile) {
	const da = declaredBoroughs(a);
	const db = declaredBoroughs(b);
	const codes = da.codes.filter((c) => db.codes.includes(c));
	const notes = [
		da.throughoutLondon ? `${a.name} declares Throughout London.` : '',
		db.throughoutLondon ? `${b.name} declares Throughout London.` : ''
	].filter(Boolean);
	return { codes, notes };
}

async function profiles(a: Pair, b: Pair, fetchFn: Fetch) {
	const [pa, pb] = await Promise.all([getCharityProfile(a.number, fetchFn), getCharityProfile(b.number, fetchFn)]);
	const missing = [!pa ? a : null, !pb ? b : null].filter((x): x is Pair => x !== null);
	return { pa, pb, missing };
}

async function registerProvenance(fetchFn: Fetch, ids: (id: string) => boolean): Promise<Provenance[]> {
	try {
		return (await charitiesProvenance(fetchFn)).filter((p) => ids(p.source_id));
	} catch {
		return [];
	}
}

const isRegisterOrUkcat = (id: string) => id.startsWith('ccew-register') || id.startsWith('ukcat');

// ------------------------------------------------------------------ community need

/** Where a borough's value sits among London boroughs with a value. Pure. */
export function tercileOf(
	code: string,
	values: Record<string, number | null | undefined>,
	higherIsWorse: boolean
): { tercile: Tercile; position: number; of: number } | null {
	const available = Object.entries(values).filter(
		(e): e is [string, number] => LONDON_CODES.has(e[0]) && typeof e[1] === 'number' && Number.isFinite(e[1])
	);
	const own = available.find(([c]) => c === code)?.[1];
	if (own === undefined) return null;
	const worse = (v: number) => (higherIsWorse ? v > own : v < own);
	const position = 1 + available.filter(([, v]) => worse(v)).length;
	const of = available.length;
	const tercile: Tercile = position <= of / 3 ? 'top' : position <= (2 * of) / 3 ? 'middle' : 'bottom';
	return { tercile, position, of };
}

export type NeedLookup = {
	borough: string;
	boroughName: string;
	indicatorId: string;
	label: string;
	/** `not_loaded`: the indicator file could not be read. */
	status: AreaValueStatus | 'not_loaded';
	value: number | null;
	tercile: Tercile | null;
	position: number | null;
	of: number | null;
};

type NeedBase = {
	criterion: 'need';
	/** Method, shared boroughs, mapping and every lookup, in plain sentences. */
	evidence: string[];
	provenance: Provenance[];
	sharedBoroughs: string[];
	lookups: NeedLookup[];
};

export type CommunityNeedInput =
	| (NeedBase & { level: NeedLevel })
	| (NeedBase & { level: null; reason: string });

export const NEED_METHOD =
	'Method: for each borough both charities declare, each need indicator mapped to their UK-CAT categories ' +
	'is placed in thirds across the London boroughs that have a value. Strong (1) = a top-third value in a ' +
	'shared borough; Partial (0.5) = middle third, or some values missing; None (0) = bottom third, or no ' +
	'borough declared by both. Not assessed when the data is missing.';

function formatValue(v: number, unit: string): string {
	if (unit.startsWith('proportion')) return `${(v * 100).toFixed(1)}%`;
	if (unit.startsWith('per 1,000')) return `${v.toFixed(1)} ${unit}`;
	return Number.isInteger(v) ? v.toLocaleString('en-GB') : v.toFixed(3);
}

const TERCILE_TEXT: Record<Tercile, string> = { top: 'top third', middle: 'middle third', bottom: 'bottom third' };

/**
 * Input for the "Community needs alignment" criterion, from real indicators in the boroughs both
 * charities declare. Never a score; `level: null` (with a reason) when the data cannot support a level.
 */
export async function communityNeed(focus: Pair, partner: Pair, fetchFn: Fetch = fetch): Promise<CommunityNeedInput> {
	const evidence = [NEED_METHOD];
	const empty = { criterion: 'need' as const, sharedBoroughs: [], lookups: [] };

	let pa: CharityProfile | null;
	let pb: CharityProfile | null;
	try {
		const p = await profiles(focus, partner, fetchFn);
		if (p.missing.length) {
			return {
				...empty,
				level: null,
				reason: `No London register profile for ${p.missing.map((m) => `${m.name} (${m.number || 'no number'})`).join(' or ')}.`,
				evidence,
				provenance: []
			};
		}
		pa = p.pa!;
		pb = p.pb!;
	} catch (e) {
		return { ...empty, level: null, reason: `Could not load the charity register extract: ${(e as Error).message}`, evidence, provenance: [] };
	}

	const regProv = await registerProvenance(fetchFn, isRegisterOrUkcat);
	const { codes, notes } = shared(pa, pb);
	evidence.push(...notes);
	if (!codes.length) {
		evidence.push('No London borough is declared by both charities.');
		return { ...empty, level: 0, evidence, provenance: regProv };
	}
	evidence.push(`Boroughs both declare: ${codes.map(boroughName).join(', ')}.`);

	const rows = rowsForUkcat([...pa.ukcat, ...pb.ukcat].map((t) => t.code));
	if (!rows.length) {
		return {
			...empty,
			sharedBoroughs: codes,
			level: null,
			reason: 'No need indicator is mapped to the UK-CAT categories of either charity.',
			evidence,
			provenance: regProv
		};
	}
	for (const r of rows) evidence.push(`Mapping (owner ${r.owner}): UK-CAT ${r.ukcat} ${r.category} → ${r.indicators.join(', ')}.`);

	const ids = [...new Set(rows.flatMap((r) => r.indicators))];
	const loaded = await Promise.all(
		ids.map(async (id) => {
			try {
				return { id, data: await getIndicator(id, 'borough', fetchFn) };
			} catch {
				return { id, data: null as IndicatorData | null };
			}
		})
	);

	const lookups: NeedLookup[] = [];
	const provenance: Provenance[] = [...regProv];
	for (const { id, data } of loaded) {
		if (data) provenance.push(data.meta.provenance);
		for (const code of codes) {
			const base = { borough: code, boroughName: boroughName(code), indicatorId: id };
			if (!data) {
				lookups.push({ ...base, label: id, status: 'not_loaded', value: null, tercile: null, position: null, of: null });
				evidence.push(`${boroughName(code)}: indicator ${id} could not be loaded.`);
				continue;
			}
			const status = areaStatus(data, code);
			const direction = data.meta.indicator.higher_is_worse;
			const value = data.values[code]?.value ?? null;
			const flat = Object.fromEntries(Object.entries(data.values).map(([c, v]) => [c, v?.value ?? null]));
			const t = status === 'available' && direction !== null ? tercileOf(code, flat, direction) : null;
			lookups.push({
				...base,
				label: data.meta.label,
				status,
				value,
				tercile: t?.tercile ?? null,
				position: t?.position ?? null,
				of: t?.of ?? null
			});
			evidence.push(
				t && value !== null
					? `${boroughName(code)}: ${data.meta.label} ${formatValue(value, data.meta.unit)}, ${t.position} of ${t.of} London boroughs from the highest need (${TERCILE_TEXT[t.tercile]}).`
					: direction === null
						? `${boroughName(code)}: ${data.meta.label} has no need direction, so it is not used.`
						: `${boroughName(code)}: ${data.meta.label} is ${status} for this borough.`
			);
		}
	}

	const assessed = lookups.filter((l) => l.tercile !== null);
	const partial = assessed.length < lookups.length;
	const result = { criterion: 'need' as const, evidence, provenance: uniqueBySource(provenance), sharedBoroughs: codes, lookups };
	if (!assessed.length)
		return { ...result, level: null, reason: 'No value is available for the mapped indicators in the shared boroughs.' };
	if (assessed.some((l) => l.tercile === 'top')) return { ...result, level: 1 };
	if (assessed.some((l) => l.tercile === 'middle') || partial) {
		if (partial) evidence.push('Some values are missing, so the level is at most Partial unless a top-third value is found.');
		return { ...result, level: 0.5 };
	}
	return { ...result, level: 0 };
}

// ------------------------------------------------------------------ evidence providers ("why" chips)

export type SharedBoroughsFact = {
	kind: 'shared_boroughs';
	status: 'documented';
	boroughs: { code: string; name: string }[];
	evidence: string;
	provenance: Provenance[];
};

/** Boroughs both charities declare (documented, from the register's area of operation). Null without profiles. */
export async function sharedBoroughs(a: Pair, b: Pair, fetchFn: Fetch = fetch): Promise<SharedBoroughsFact | null> {
	const { pa, pb, missing } = await profiles(a, b, fetchFn);
	if (missing.length || !pa || !pb) return null;
	const { codes, notes } = shared(pa, pb);
	return {
		kind: 'shared_boroughs',
		status: 'documented',
		boroughs: codes.map((code) => ({ code, name: boroughName(code) })),
		evidence: [
			codes.length ? `Both declare ${codes.map(boroughName).join(', ')}.` : 'No London borough declared by both.',
			...notes
		].join(' '),
		provenance: await registerProvenance(fetchFn, (id) => id.startsWith('ccew-register'))
	};
}

export type CommonFundersFact = {
	kind: 'common_funders';
	status: 'documented';
	window: FunderWindow;
	funders: { funderId: string; funderName: string | null; grantsFocus: number; grantsPartner: number }[];
	evidence: string;
	provenance: Provenance[];
};

/** Funders with documented awards to both (360Giving via GrantNav). Null when a number is invalid. */
export async function commonFunders(
	a: Pair,
	b: Pair,
	fetchFn: Fetch = fetch,
	window: FunderWindow = '5y'
): Promise<CommonFundersFact | null> {
	const list = await loadCommonFunders(a.number, b.number, window, fetchFn);
	if (list === null) return null;
	let provenance: Provenance[] = [];
	try {
		provenance = await fundersProvenance(fetchFn);
	} catch {
		/* provenance is optional for the fact itself */
	}
	const span = window === '5y' ? 'in the last five years' : 'in any year of the export';
	return {
		kind: 'common_funders',
		status: 'documented',
		window,
		funders: list.map((f) => ({
			funderId: f.funderId,
			funderName: f.funderName,
			grantsFocus: f.a.grants,
			grantsPartner: f.b.grants
		})),
		evidence: list.length
			? `${list.length} funder${list.length === 1 ? '' : 's'} made awards to both ${span}: ${list
					.slice(0, 3)
					.map((f) => f.funderName ?? f.funderId)
					.join(', ')}${list.length > 3 ? ', …' : ''}.`
			: `No funder in the 360Giving data made awards to both ${span}. Absence is not evidence of no funding.`,
		provenance
	};
}

export type SharedTrusteeFact = {
	kind: 'shared_trustees';
	/** Documented when matched by the register's trustee ID, inferred when by name match. */
	status: 'documented' | 'inferred';
	method: SharedTrusteeMethod;
	count: number;
	evidence: string;
	provenance: Provenance[];
};

/**
 * Shared-trustee counts between two charities, one fact per matching method. Counts only: no
 * names or IDs of people are read or returned. [] when none; null without a profile.
 */
export async function sharedTrusteeCount(a: Pair, b: Pair, fetchFn: Fetch = fetch): Promise<SharedTrusteeFact[] | null> {
	const { pa, pb, missing } = await profiles(a, b, fetchFn);
	if (missing.length || !pa || !pb) return null;
	const links =
		pa.shared_trustees.filter((l) => l.other_number === pb.number).length > 0
			? pa.shared_trustees.filter((l) => l.other_number === pb.number)
			: pb.shared_trustees.filter((l) => l.other_number === pa.number);
	if (!links.length) return [];
	const prov = await registerProvenance(fetchFn, (id) => id.startsWith('ccew-shared-trustees'));
	return links.map((l) => {
		const documented = l.method === 'trustee_id';
		return {
			kind: 'shared_trustees',
			status: documented ? 'documented' : 'inferred',
			method: l.method,
			count: l.count,
			evidence: documented
				? `${l.count} shared trustee${l.count === 1 ? '' : 's'} (count only), matched by the register's trustee ID.`
				: `${l.count} possible shared trustee${l.count === 1 ? '' : 's'} (count only), matched by name. Could be different people.`,
			provenance: prov.filter((p) => p.source_id.includes(documented ? 'by-id' : 'name-match'))
		};
	});
}

export type ServiceSummary = {
	serviceId: string;
	name: string | null;
	boroughCode: string | null;
	lat: number | null;
	lng: number | null;
	schedule: string | null;
	url: string | null;
	distanceKm: number | null;
};

export type NearbyServicesFact = {
	kind: 'nearby_services';
	status: 'inferred';
	method: OrganisationMatchMethod;
	/** 0–1 confidence that these Open Sessions listings belong to this charity. */
	confidence: number;
	services: ServiceSummary[];
	evidence: string;
	provenance: Provenance[];
};

/**
 * Open Sessions listings that appear to belong to the charity (matched by name; inferred, with a
 * confidence). With `near`, only those within `radiusKm`, nearest first. Null when nothing matches.
 */
export async function nearbyServices(
	partner: Pair & { website?: string | null },
	fetchFn: Fetch = fetch,
	opts: { near?: { lat: number; lng: number }; radiusKm?: number; minConfidence?: number } = {}
): Promise<NearbyServicesFact | null> {
	const { near, radiusKm = 3, minConfidence = 0.6 } = opts;
	const matches = await getServicesByOrganisation({ name: partner.name, website: partner.website ?? null }, fetchFn);
	const best = matches.find((m) => m.confidence >= minConfidence);
	if (!best) return null;
	let services: ServiceSummary[] = best.services.map((s) => ({
		serviceId: s.service_id,
		name: s.name,
		boroughCode: s.borough_code,
		lat: s.lat,
		lng: s.lng,
		schedule: s.schedule_summary,
		url: s.url,
		distanceKm:
			near && s.lat !== null && s.lng !== null ? Math.round(distanceKm(near.lat, near.lng, s.lat, s.lng) * 10) / 10 : null
	}));
	if (near) {
		services = services
			.filter((s) => s.distanceKm !== null && s.distanceKm <= radiusKm)
			.sort((x, y) => (x.distanceKm ?? 0) - (y.distanceKm ?? 0));
		if (!services.length) return null;
	}
	let provenance: Provenance[] = [];
	try {
		provenance = (await servicesProvenance(fetchFn)).filter((p) => p.evidence_type === 'directory_listing');
	} catch {
		/* provenance is optional for the fact itself */
	}
	return {
		kind: 'nearby_services',
		status: 'inferred',
		method: best.method,
		confidence: best.confidence,
		services,
		evidence: `${services.length} Open Sessions listing${services.length === 1 ? '' : 's'}${
			near ? ` within ${radiusKm} km` : ''
		}, matched to ${partner.name} by ${best.method === 'website' ? 'website' : 'name'} (confidence ${best.confidence.toFixed(2)}).`,
		provenance
	};
}

/** For tests and the README: the indicator ids the table can ask for. */
export const MAPPED_INDICATOR_IDS = [...new Set(NEED_INDICATORS.flatMap((r) => r.indicators))];
