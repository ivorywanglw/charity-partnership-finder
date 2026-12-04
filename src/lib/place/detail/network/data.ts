/**
 * Network data for the charity detail section. ILLUSTRATIVE (fake) for now.
 *
 * `getNetwork` is shaped like the future API so the components do not change when real data lands:
 * - Shared trustees will come from the Place pipeline's relationship table, computed from register
 *   trustee IDs and published as COUNTS ONLY. No trustee names or IDs ever leave the pipeline, so
 *   nothing in these types can carry them.
 * - Common funders will come from the funder module's grant library (`/api/funders`, 360Giving
 *   grants deduplicated by grant identifier), over an adjustable period that defaults to five years.
 *   Funders are organisations, so their names may be shown.
 *
 * Every value returned here today is invented and deterministic (seeded on the ids), so the
 * interface can be built and reviewed. Callers must keep showing the Illustrative badge while
 * `illustrative` is true.
 */
import { ILLUSTRATIVE, seeded } from '../../fake.js';
import type { Provenance } from '../../types.js';

export type EdgeStatus = 'documented' | 'calculated' | 'inferred';
export type RelationshipType = 'shared_trustees' | 'common_funders';

/** A funder is an organisation, so its name is allowed. */
export type FunderRef = { id: string; name: string };

export type NetworkNode = {
	/** Same id space as `CharityRef.id` for charities in the peer set. */
	id: string;
	/** Name from the source. The UI prefers the workspace's own name for peers it already knows. */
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
	/** Common funders only. Never set for shared trustees. */
	funders?: FunderRef[];
	status: EdgeStatus;
	/** Short human-readable label naming the evidence behind the edge. */
	evidence: string;
	illustrative: boolean;
};

/** Whether each source covers a charity. `false` means "No data", which is different from 0. */
export type Coverage = { trustees: boolean; grants: boolean };

export type GrantPeriod = { years: number; from: string; to: string };

export type NetworkResult = {
	charityId: string;
	nodes: NetworkNode[];
	edges: NetworkEdge[];
	/** Coverage for this charity and every peer id passed in. */
	coverage: Record<string, Coverage>;
	period: GrantPeriod;
	/** Trustee relationships describe current appointments on this extract date. */
	trusteesAsOf: string;
	provenance: Provenance[];
	illustrative: boolean;
};

export type NetworkOptions = {
	/** Grant period for common funders, in years back from the latest grant data. Default 5. */
	years?: number;
};

export const PERIOD_OPTIONS = [3, 5, 10] as const;
export const DEFAULT_YEARS = 5;

/** Data observed through this date (illustrative). */
const OBSERVED_THROUGH = '2026-10-31';
const TRUSTEES_AS_OF = '2026-11-30';

/** Clearly invented funder names, so no real funder is shown funding a real charity. */
const ILLUSTRATIVE_FUNDERS: FunderRef[] = [
	'Illustrative Community Trust',
	'Example City Foundation',
	'Sample Neighbourhood Fund',
	'Demo Youth Trust',
	'Placeholder Health Foundation',
	'Example Arts Fund',
	'Sample Housing Trust',
	'Sample Community Grants Fund'
].map((name, i) => ({ id: `illustrative-funder-${i + 1}`, name }));

const MAX_OUTSIDE_NODES = 4;

const pairKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

export function grantPeriod(years: number, through = OBSERVED_THROUGH): GrantPeriod {
	const to = new Date(`${through}T00:00:00Z`);
	const from = new Date(to);
	from.setUTCFullYear(from.getUTCFullYear() - years);
	from.setUTCDate(from.getUTCDate() + 1);
	return { years, from: from.toISOString().slice(0, 10), to: through };
}

function fakeCoverage(id: string): Coverage {
	return { trustees: seeded(`net:tcov:${id}`) > 0.08, grants: seeded(`net:gcov:${id}`) > 0.15 };
}

function fakeSharedTrustees(a: string, b: string): { count: number; status: EdgeStatus } {
	const key = pairKey(a, b);
	const r = seeded(`net:st:${key}`);
	const count = r < 0.75 ? 0 : r < 0.92 ? 1 : r < 0.98 ? 2 : 3;
	const s = seeded(`net:sts:${key}`);
	const status: EdgeStatus = s < 0.35 ? 'documented' : s < 0.8 ? 'calculated' : 'inferred';
	return { count, status };
}

/** Funders that gave to both charities within the period. Grows (never shrinks) as the period widens. */
function fakeCommonFunders(a: string, b: string, years: number): FunderRef[] {
	const key = pairKey(a, b);
	return ILLUSTRATIVE_FUNDERS.filter((_, i) => {
		if (seeded(`net:cf:${key}:${i}`) >= 0.08) return false;
		const yearsSinceLatestGrant = Math.floor(seeded(`net:cfy:${key}:${i}`) * 10);
		return yearsSinceLatestGrant < years;
	});
}

const TRUSTEE_EVIDENCE: Record<EdgeStatus, string> = {
	documented: 'Register lists the same trustees at both',
	calculated: 'Matched on register trustee IDs',
	inferred: 'Matched on trustee names; may not be the same people'
};

function trusteeEdge(source: string, target: string, count: number, status: EdgeStatus): NetworkEdge {
	return {
		id: `shared_trustees:${source}:${target}`,
		source,
		target,
		type: 'shared_trustees',
		count,
		status,
		evidence: `${TRUSTEE_EVIDENCE[status]}, ${TRUSTEES_AS_OF}`,
		illustrative: true
	};
}

function funderEdge(source: string, target: string, funders: FunderRef[], period: GrantPeriod): NetworkEdge {
	return {
		id: `common_funders:${source}:${target}`,
		source,
		target,
		type: 'common_funders',
		count: funders.length,
		funders,
		status: 'calculated',
		evidence: `360Giving grants to both, ${period.from} to ${period.to}`,
		illustrative: true
	};
}

/** Edges between two charities, given what each source covers. Only edges with count > 0. */
function pairEdges(
	source: string,
	target: string,
	covS: Coverage,
	covT: Coverage,
	period: GrantPeriod
): NetworkEdge[] {
	const out: NetworkEdge[] = [];
	if (covS.trustees && covT.trustees) {
		const st = fakeSharedTrustees(source, target);
		if (st.count > 0) out.push(trusteeEdge(source, target, st.count, st.status));
	}
	if (covS.grants && covT.grants) {
		const funders = fakeCommonFunders(source, target, period.years);
		if (funders.length) out.push(funderEdge(source, target, funders, period));
	}
	return out;
}

/**
 * First-degree connections between a charity and its peers, plus illustrative second-degree
 * connections (peers or outside charities linked through a first-degree peer).
 * Future: `GET /api/place/network?charity=<id>&peers=<ids>&years=<n>` (shape unchanged).
 */
export async function getNetwork(
	charityId: string,
	peerIds: string[],
	options: NetworkOptions = {}
): Promise<NetworkResult> {
	const years = options.years ?? DEFAULT_YEARS;
	const period = grantPeriod(years);
	const peers = [...new Set(peerIds)].filter((id) => id && id !== charityId);
	const centreCov = fakeCoverage(charityId);

	const coverage: Record<string, Coverage> = { [charityId]: centreCov };
	const edges: NetworkEdge[] = [];
	const first = new Set<string>();
	for (const id of peers) {
		coverage[id] = fakeCoverage(id);
		const found = pairEdges(charityId, id, centreCov, coverage[id], period);
		if (found.length) first.add(id);
		edges.push(...found);
	}

	// Second degree: peers with no direct connection, linked through one first-degree peer.
	const second = new Set<string>();
	for (const id of peers) {
		if (first.has(id)) continue;
		for (const via of first) {
			if (seeded(`net:2:${pairKey(via, id)}`) >= 0.2) continue;
			const found = pairEdges(via, id, coverage[via], coverage[id], period);
			if (!found.length) continue;
			second.add(id);
			edges.push(...found);
			break;
		}
	}

	// Second degree outside the peer set (names will come from the register).
	const outside: NetworkNode[] = [];
	for (const via of first) {
		const n = seeded(`net:out:${via}`) < 0.3 ? 1 : 0;
		for (let j = 0; j < n && outside.length < MAX_OUTSIDE_NODES; j++) {
			const id = `outside:${via}:${j}`;
			outside.push({ id, name: `Other charity ${outside.length + 1}`, number: null, degree: 2, inPeerSet: false });
			const st = fakeSharedTrustees(via, id);
			edges.push(trusteeEdge(via, id, Math.max(1, st.count), st.status));
		}
	}

	const nodes: NetworkNode[] = [
		{ id: charityId, name: null, number: null, degree: 0, inPeerSet: false },
		...peers
			.filter((id) => first.has(id) || second.has(id))
			.map((id): NetworkNode => ({ id, name: null, number: null, degree: first.has(id) ? 1 : 2, inPeerSet: true })),
		...outside
	];

	return {
		charityId,
		nodes,
		edges,
		coverage,
		period,
		trusteesAsOf: TRUSTEES_AS_OF,
		provenance: [ILLUSTRATIVE],
		illustrative: true
	};
}
