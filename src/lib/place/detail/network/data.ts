/**
 * Network data for the charity detail section, from the real static Place exports:
 *
 * - Shared trustees: `getCharityProfile(number).shared_trustees` (Charity Commission register
 *   extract). COUNTS ONLY: no trustee names or IDs are in the export, so nothing here can carry
 *   them. Each link names its method: `trustee_id` (same register trustee ID on both boards,
 *   shown as documented) or `name_match` (same normalised name under different IDs, lower
 *   confidence, shown as inferred).
 * - Common funders: `commonFunders(a, b, window)` over 360Giving grants in the GrantNav London
 *   export, for the last five years (default) or every award date in the export. Funders are
 *   organisations, so their names are shown, with each side's grant count.
 *
 * First degree: this charity and each peer in the workspace's peer set. Second degree: peers with
 * no direct link that connect to a first-degree peer (shared trustees or common funders), and
 * charities outside the peer set that share trustees with a first-degree peer.
 *
 * Coverage ("No data", never shown as 0): trustees are covered when the charity is a London
 * charity in the register export; funders are covered when the 360Giving export has at least one
 * grant to it (absence from 360Giving is not evidence of no funding).
 */
import {
	getCharitiesIndex,
	getCharityProfile,
	provenance as charitiesProvenance,
	type CharityProfile,
	type SharedTrusteeLink,
	type SharedTrusteeMethod
} from '../../real/charities.js';
import {
	charityNumber,
	commonFunders,
	fundersIndex,
	getFunders,
	provenance as fundersProvenance,
	type FunderSide,
	type FunderWindow,
	type FundersIndex,
	type SharedFunder
} from '../../real/funders.js';
import type { CharityRef, Provenance } from '../../types.js';

export type { FunderWindow, SharedTrusteeMethod };

export type EdgeStatus = 'documented' | 'calculated' | 'inferred';
export type RelationshipType = 'shared_trustees' | 'common_funders';

/**
 * A funder is an organisation, so its name is allowed. `a` is the funder's grants to the edge's
 * source charity in the period, `b` its grants to the target.
 */
export type FunderRef = { id: string; name: string; a: FunderSide; b: FunderSide };

export type NetworkNode = {
	/** Same id space as `CharityRef.id` for peers; `GB-CHC-<number>` for charities outside the peer set. */
	id: string;
	/** Name from the register. The UI prefers the workspace's own name for peers it already knows. */
	name: string | null;
	number: string | null;
	/** 0 = this charity, 1 = connected directly, 2 = connected through a first-degree charity. */
	degree: 0 | 1 | 2;
	/** True when the charity is one of the peers passed in (and so may have a workspace location). */
	inPeerSet: boolean;
};

export type NetworkEdge = {
	id: string;
	source: string;
	target: string;
	type: RelationshipType;
	/** Shared-trustee count or common-funder count. Edges are only returned when count > 0. */
	count: number;
	/** Shared trustees only: how the trustees were matched. One edge per method. */
	method?: SharedTrusteeMethod;
	/** Common funders only, alphabetical. Never set for shared trustees. */
	funders?: FunderRef[];
	status: EdgeStatus;
	/** Short human-readable label naming the evidence behind the edge. */
	evidence: string;
	illustrative: boolean;
};

/** Whether each source covers a charity. `false` means "No data", which is different from 0. */
export type Coverage = { trustees: boolean; grants: boolean };

/** Grant period for common funders. `from` is null for every award date in the export. */
export type GrantPeriod = { window: FunderWindow; from: string | null; to: string };

export type NetworkResult = {
	charityId: string;
	nodes: NetworkNode[];
	edges: NetworkEdge[];
	/** Coverage for this charity and every peer id passed in. */
	coverage: Record<string, Coverage>;
	period: GrantPeriod;
	/** Trustee relationships describe current appointments on this register extract date. */
	trusteesAsOf: string;
	/** Other London charities outside the peer set that share trustees with this charity directly (not drawn). */
	outsideDirect: number;
	/** Second-degree charities outside the peer set that were found but not drawn (display limit). */
	outsideNotShown: number;
	provenance: Provenance[];
	illustrative: boolean;
};

/** A charity to look up: a workspace id (`GB-CHC-<n>`) or a ref with its registered number. */
export type CharityKey = Pick<CharityRef, 'id'> & { number?: string | null };

export type NetworkOptions = {
	/** Grant period for common funders. Default `5y`. */
	window?: FunderWindow;
	/** Pass SvelteKit's `fetch` in a load function. Defaults to the global fetch. */
	fetchFn?: typeof fetch;
};

export const PERIOD_OPTIONS: readonly { value: FunderWindow; label: string }[] = [
	{ value: '5y', label: 'Last 5 years' },
	{ value: 'all', label: 'All years in the data' }
];
export const DEFAULT_WINDOW: FunderWindow = '5y';

/** Charities outside the peer set drawn at most (the rest are counted in `outsideNotShown`). */
export const MAX_OUTSIDE_NODES = 12;

export const METHOD_LABELS: Record<SharedTrusteeMethod, string> = {
	trustee_id: 'Matched on trustee ID',
	name_match: 'Matched on trustee name (lower confidence)'
};

const METHOD_STATUS: Record<SharedTrusteeMethod, EdgeStatus> = {
	trustee_id: 'documented',
	name_match: 'inferred'
};

function dayBefore(iso: string): string {
	const d = new Date(`${iso}T00:00:00Z`);
	d.setUTCDate(d.getUTCDate() - 1);
	return d.toISOString().slice(0, 10);
}

/** The grant period for a window, from the funders export's own window dates. */
export function grantPeriod(window: FunderWindow, windows: FundersIndex['windows']): GrantPeriod {
	const w = windows[window];
	return { window, from: w.start ?? null, to: dayBefore(w.end_exclusive) };
}

/** "between 2021-12-05 and 2026-12-04", or "in any year up to 2026-12-04" for every award date. */
export function periodText(period: GrantPeriod): string {
	return period.from ? `between ${period.from} and ${period.to}` : `in any year up to ${period.to}`;
}

type Charity = { id: string; no: number | null };

const idOf = (c: string | CharityKey) => (typeof c === 'string' ? c : c.id);

function numberOf(c: string | CharityKey): number | null {
	if (typeof c === 'string') return charityNumber(c);
	return (c.number ? charityNumber(c.number) : null) ?? charityNumber(c.id);
}

const chc = (no: number) => `GB-CHC-${no}`;

function trusteeEdge(
	source: string,
	target: string,
	link: SharedTrusteeLink,
	asOf: string
): NetworkEdge {
	return {
		id: `shared_trustees:${link.method}:${source}:${target}`,
		source,
		target,
		type: 'shared_trustees',
		count: link.count,
		method: link.method,
		status: METHOD_STATUS[link.method],
		evidence:
			link.method === 'trustee_id'
				? `Same Charity Commission trustee ID on both boards, register of ${asOf}`
				: `Same trustee name under different trustee IDs, register of ${asOf}; may be different people`,
		illustrative: false
	};
}

function funderEdge(
	source: string,
	target: string,
	shared: SharedFunder[],
	period: GrantPeriod
): NetworkEdge {
	const funders = shared
		.map((f): FunderRef => ({
			id: f.funderId,
			name: f.funderName ?? f.funderId,
			a: { ...f.a },
			b: { ...f.b }
		}))
		.sort(
			(x, y) => x.name.localeCompare(y.name, 'en-GB') || (x.id < y.id ? -1 : x.id > y.id ? 1 : 0)
		);
	return {
		id: `common_funders:${source}:${target}`,
		source,
		target,
		type: 'common_funders',
		count: funders.length,
		funders,
		status: 'documented',
		evidence: `360Giving grants (GrantNav) to both, ${periodText(period)}`,
		illustrative: false
	};
}

function dedupeProvenance(items: Provenance[]): Provenance[] {
	const seen = new Set<string>();
	return items.filter((p) => !seen.has(p.source_id) && !!seen.add(p.source_id));
}

/**
 * First-degree connections between a charity and its peers, plus second-degree connections
 * through first-degree peers. Real data from the static charities and funders exports.
 */
export async function getNetwork(
	charity: string | CharityKey,
	peers: (string | CharityKey)[],
	options: NetworkOptions = {}
): Promise<NetworkResult> {
	const fetchFn = options.fetchFn ?? fetch;
	const window = options.window ?? DEFAULT_WINDOW;
	const centre: Charity = { id: idOf(charity), no: numberOf(charity) };

	// Unique peers by id and by charity number; never this charity.
	const peerList: Charity[] = [];
	const ids = new Set([centre.id]);
	const known = new Set<number>(centre.no === null ? [] : [centre.no]);
	for (const p of peers) {
		const c: Charity = { id: idOf(p), no: numberOf(p) };
		if (!c.id || ids.has(c.id) || (c.no !== null && known.has(c.no))) continue;
		ids.add(c.id);
		if (c.no !== null) known.add(c.no);
		peerList.push(c);
	}
	const all = [centre, ...peerList];

	const [index, fIndex, cProv, fProv, profiles, funderLists] = await Promise.all([
		getCharitiesIndex(fetchFn),
		fundersIndex(fetchFn),
		charitiesProvenance(fetchFn),
		fundersProvenance(fetchFn),
		Promise.all(all.map((c) => (c.no === null ? null : getCharityProfile(c.no, fetchFn)))),
		Promise.all(all.map((c) => (c.no === null ? null : getFunders(chc(c.no), fetchFn))))
	]);
	const asOf = index.as_of;
	const period = grantPeriod(window, fIndex.windows);

	const profile = new Map<string, CharityProfile | null>();
	const coverage: Record<string, Coverage> = {};
	all.forEach((c, i) => {
		profile.set(c.id, profiles[i]);
		coverage[c.id] = { trustees: profiles[i] !== null, grants: (funderLists[i]?.length ?? 0) > 0 };
	});

	const trusteeEdges = (a: Charity, b: Charity): NetworkEdge[] => {
		const p = profile.get(a.id);
		if (!p || b.no === null || !coverage[b.id].trustees) return [];
		const other = String(b.no);
		return p.shared_trustees
			.filter((l) => l.other_number === other && l.count > 0)
			.map((l) => trusteeEdge(a.id, b.id, l, asOf));
	};
	const funderEdges = async (a: Charity, b: Charity): Promise<NetworkEdge[]> => {
		if (a.no === null || b.no === null || !coverage[a.id].grants || !coverage[b.id].grants)
			return [];
		const shared = await commonFunders(chc(a.no), chc(b.no), window, fetchFn);
		return shared?.length ? [funderEdge(a.id, b.id, shared, period)] : [];
	};
	const pairEdges = async (a: Charity, b: Charity) => [
		...trusteeEdges(a, b),
		...(await funderEdges(a, b))
	];

	const edges: NetworkEdge[] = [];

	// First degree: this charity and each peer.
	const first = new Set<string>();
	const direct = await Promise.all(peerList.map((p) => pairEdges(centre, p)));
	peerList.forEach((p, i) => {
		if (!direct[i].length) return;
		first.add(p.id);
		edges.push(...direct[i]);
	});
	const firstPeers = peerList.filter((p) => first.has(p.id));

	// Second degree in the peer set: peers with no direct link, through each first-degree peer.
	const second = new Set<string>();
	const rest = peerList.filter((p) => !first.has(p.id));
	const via = await Promise.all(
		rest.map((p) => Promise.all(firstPeers.map((v) => pairEdges(v, p))))
	);
	rest.forEach((p, i) => {
		const found = via[i].flat();
		if (!found.length) return;
		second.add(p.id);
		edges.push(...found);
	});

	// Second degree outside the peer set: shared trustees of first-degree peers (loader order:
	// trustee-ID links first). Charities linked to this charity directly are not second degree.
	const centreLinks = new Set(
		(profile.get(centre.id)?.shared_trustees ?? []).map((l) => Number(l.other_number))
	);
	const outsideDirect = [...centreLinks].filter((n) => !known.has(n)).length;
	const order: number[] = [];
	const links: { via: Charity; link: SharedTrusteeLink }[] = [];
	for (const v of firstPeers) {
		for (const link of profile.get(v.id)?.shared_trustees ?? []) {
			const n = Number(link.other_number);
			if (link.count <= 0 || known.has(n) || centreLinks.has(n) || ids.has(chc(n))) continue;
			if (!order.includes(n)) order.push(n);
			links.push({ via: v, link });
		}
	}
	const shown = order.slice(0, MAX_OUTSIDE_NODES);
	const shownSet = new Set(shown);
	const outsideProfiles = await Promise.all(shown.map((n) => getCharityProfile(n, fetchFn)));
	for (const { via: v, link } of links) {
		if (shownSet.has(Number(link.other_number)))
			edges.push(trusteeEdge(v.id, chc(Number(link.other_number)), link, asOf));
	}

	const nodes: NetworkNode[] = [
		{
			id: centre.id,
			name: profile.get(centre.id)?.name ?? null,
			number: centre.no === null ? null : String(centre.no),
			degree: 0,
			inPeerSet: false
		},
		...peerList
			.filter((p) => first.has(p.id) || second.has(p.id))
			.map((p): NetworkNode => ({
				id: p.id,
				name: profile.get(p.id)?.name ?? null,
				number: p.no === null ? null : String(p.no),
				degree: first.has(p.id) ? 1 : 2,
				inPeerSet: true
			})),
		...shown.map((n, i): NetworkNode => ({
			id: chc(n),
			name: outsideProfiles[i]?.name ?? null,
			number: String(n),
			degree: 2,
			inPeerSet: false
		}))
	];

	// Register names and shared-trustee sources; not UK-CAT, provision or the export's own coordinates.
	const used = cProv.filter((p) => /^ccew-register-|shared-trustees/.test(p.source_id));

	return {
		charityId: centre.id,
		nodes,
		edges,
		coverage,
		period,
		trusteesAsOf: asOf,
		outsideDirect,
		outsideNotShown: order.length - shown.length,
		provenance: dedupeProvenance([...used, ...fProv]),
		illustrative: false
	};
}
