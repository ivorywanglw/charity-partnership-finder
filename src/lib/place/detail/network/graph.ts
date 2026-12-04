/**
 * Pure helpers for the Network section: radial graph layout, table rows, count wording and the
 * map line layers. No Svelte, no fetching, so they are unit-tested in graph.test.ts.
 */
import type { CharityRef, LineItem, LineLayer, Provenance } from '../../types.js';
import type { EdgeStatus, FunderRef, NetworkEdge, NetworkNode, NetworkResult, RelationshipType } from './data.js';

export const OWNER = 'network';
export const NO_DATA = 'No data';

export const TYPE_LABELS: Record<RelationshipType, string> = {
	shared_trustees: 'Shared trustees',
	common_funders: 'Common funders'
};

/** Teal and amber: distinguishable with common colour-vision deficiencies. Status uses dashes. */
export const TYPE_COLORS: Record<RelationshipType, string> = {
	shared_trustees: '#0f766e',
	common_funders: '#b45309'
};

export const STATUS_LABELS: Record<EdgeStatus, string> = {
	documented: 'Documented',
	calculated: 'Calculated',
	inferred: 'Inferred'
};

export const STATUS_HELP: Record<EdgeStatus, string> = {
	documented: 'From published records: the same register trustee ID on both boards, or grants to both from the same funder.',
	calculated: 'Computed from published records.',
	inferred: 'Matched on trustee names under different IDs, so it may be two different people.'
};

/** Statuses the real network data uses (shared trustees by ID or by name, common funders). */
export const USED_STATUSES: EdgeStatus[] = ['documented', 'inferred'];

/** SVG stroke-dasharray per status (empty string = solid). */
export const STATUS_DASH: Record<EdgeStatus, string> = {
	documented: '',
	calculated: '7 4',
	inferred: '1.5 4'
};

/** Charity locations come from the workspace's peer search: registered addresses. */
export const LOCATION_PROVENANCE: Provenance = {
	source_id: 'workspace-registered-addresses',
	title: 'Charity registered addresses (peer finder)',
	publisher: 'OpenCharities (Charity Commission register)',
	source_url: 'https://opencharities.uk/data',
	licence: 'See source',
	attribution: 'Registered address, not a service location.',
	retrieved_at: 'search time',
	as_of: 'search time',
	resolution: 'Registered address postcode',
	evidence_type: 'registered_address'
};

/** "Funder: 2 grants to A, 1 to B" (counts in the edge's grant period). */
export function funderText(f: FunderRef, sourceName: string, targetName: string): string {
	const grants = (n: number) => `${n} grant${n === 1 ? '' : 's'}`;
	return `${f.name}: ${grants(f.a.grants)} to ${sourceName}, ${f.b.grants} to ${targetName}`;
}

/** Funder names for a short label: the first few, then "and N more". */
export function funderNames(funders: FunderRef[] | undefined, max = 5): string {
	if (!funders?.length) return '';
	const names = funders.slice(0, max).map((f) => f.name);
	const more = funders.length - names.length;
	return more > 0 ? `${names.join(', ')} and ${more} more` : names.join(', ');
}

/** "No data" for null; otherwise "0 shared trustees", "1 common funder", ... */
export function countText(type: RelationshipType, count: number | null): string {
	if (count === null) return NO_DATA;
	const noun = type === 'shared_trustees' ? 'shared trustee' : 'common funder';
	return `${count} ${noun}${count === 1 ? '' : 's'}`;
}

/** Prefer the workspace's own name for a charity it already knows. */
export function nodeName(node: Pick<NetworkNode, 'id' | 'name'>, refs: Map<string, CharityRef>): string {
	return refs.get(node.id)?.name || node.name || 'Unnamed charity';
}

export function shortLabel(name: string, max = 18): string {
	return name.length > max ? `${name.slice(0, max - 1).trimEnd()}…` : name;
}

/** Drawn thickness from a count (graph and map share the idea; the map scales `weight` itself). */
export function edgeWidth(count: number): number {
	return Math.min(1.25 + Math.max(count, 1) * 1.25, 6.25);
}

const pair = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`);

// ---------------------------------------------------------------------------------------------
// Radial layout
// ---------------------------------------------------------------------------------------------

export type LayoutNode = {
	id: string;
	degree: 0 | 1 | 2;
	inPeerSet: boolean;
	x: number;
	y: number;
	r: number;
	angle: number;
	labelX: number;
	labelY: number;
	anchor: 'start' | 'middle' | 'end';
};

export type LayoutEdge = {
	id: string;
	type: RelationshipType;
	status: EdgeStatus;
	count: number;
	degree: 1 | 2;
	x1: number;
	y1: number;
	x2: number;
	y2: number;
	width: number;
	edge: NetworkEdge;
};

export type RadialLayout = {
	width: number;
	height: number;
	cx: number;
	cy: number;
	r1: number;
	r2: number;
	nodes: LayoutNode[];
	edges: LayoutEdge[];
};

/** The outer ring sits beyond the inner ring's labels so names on the two rings do not overlap. */
export const GRAPH_SIZE = { width: 640, height: 460, r1: 100, r2: 205 };

/** Parent (first-degree node) of each second-degree node: the first one it is linked through. */
export function secondDegreeParents(result: NetworkResult): Map<string, string> {
	const degree = new Map(result.nodes.map((n) => [n.id, n.degree]));
	const parents = new Map<string, string>();
	for (const e of result.edges) {
		const [a, b] = [degree.get(e.source), degree.get(e.target)];
		if (a === 1 && b === 2 && !parents.has(e.target)) parents.set(e.target, e.source);
		else if (a === 2 && b === 1 && !parents.has(e.source)) parents.set(e.source, e.target);
	}
	return parents;
}

/**
 * This charity in the centre, first-degree charities evenly on the inner ring, second-degree
 * charities on the outer ring next to the first-degree charity they are linked through.
 * Two relationship types between the same pair are drawn as parallel lines, slightly apart.
 */
export function radialLayout(result: NetworkResult, size = GRAPH_SIZE): RadialLayout {
	const { width, height, r1, r2 } = size;
	const cx = width / 2;
	const cy = height / 2;
	const nodes = new Map<string, LayoutNode>();

	const place = (n: NetworkNode, radius: number, angle: number, r: number) => {
		const x = cx + radius * Math.cos(angle);
		const y = cy + radius * Math.sin(angle);
		const c = Math.cos(angle);
		const anchor = radius === 0 ? 'middle' : c > 0.12 ? 'start' : c < -0.12 ? 'end' : 'middle';
		const gap = r + 5;
		const labelX = anchor === 'middle' ? x : x + Math.sign(c) * gap;
		const labelY =
			radius === 0 ? y + r + 14 : anchor === 'middle' ? y + Math.sign(Math.sin(angle) || 1) * (gap + 6) + 3 : y + 3.5;
		nodes.set(n.id, { id: n.id, degree: n.degree, inPeerSet: n.inPeerSet, x, y, r, angle, labelX, labelY, anchor });
	};

	const centre = result.nodes.find((n) => n.degree === 0);
	if (centre) place(centre, 0, 0, 14);

	const first = result.nodes.filter((n) => n.degree === 1);
	const sector = first.length ? (Math.PI * 2) / first.length : Math.PI * 2;
	first.forEach((n, i) => place(n, r1, -Math.PI / 2 + i * sector, 8));

	const parents = secondDegreeParents(result);
	const children = new Map<string, NetworkNode[]>();
	const orphans: NetworkNode[] = [];
	for (const n of result.nodes.filter((n) => n.degree === 2)) {
		const p = parents.get(n.id);
		if (p && nodes.has(p)) children.set(p, [...(children.get(p) ?? []), n]);
		else orphans.push(n);
	}
	for (const [p, kids] of children) {
		const base = nodes.get(p)!.angle;
		const step = Math.min((sector * 0.85) / kids.length, 0.32);
		// A lone child sits slightly off its parent's angle so the link does not run along the parent's label.
		const nudge = kids.length === 1 ? Math.min(sector * 0.3, 0.2) : 0;
		kids.forEach((n, j) => place(n, r2, base + nudge + (j - (kids.length - 1) / 2) * step, 6));
	}
	orphans.forEach((n, i) => place(n, r2, -Math.PI / 2 + (i + 0.5) * ((Math.PI * 2) / orphans.length), 6));

	const byPair = new Map<string, NetworkEdge[]>();
	for (const e of result.edges) {
		if (!nodes.has(e.source) || !nodes.has(e.target)) continue;
		const k = pair(e.source, e.target);
		byPair.set(k, [...(byPair.get(k) ?? []), e]);
	}
	const edges: LayoutEdge[] = [];
	for (const group of byPair.values()) {
		group.forEach((e, j) => {
			const a = nodes.get(e.source)!;
			const b = nodes.get(e.target)!;
			const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
			const off = (j - (group.length - 1) / 2) * 4;
			const nx = (-(b.y - a.y) / len) * off;
			const ny = ((b.x - a.x) / len) * off;
			edges.push({
				id: e.id,
				type: e.type,
				status: e.status,
				count: e.count,
				degree: a.degree === 2 || b.degree === 2 ? 2 : 1,
				x1: a.x + nx,
				y1: a.y + ny,
				x2: b.x + nx,
				y2: b.y + ny,
				width: edgeWidth(e.count),
				edge: e
			});
		});
	}

	return { width, height, cx, cy, r1, r2, nodes: [...nodes.values()], edges };
}

// ---------------------------------------------------------------------------------------------
// Table rows
// ---------------------------------------------------------------------------------------------

export type PeerRow = {
	id: string;
	name: string;
	number: string;
	href?: string;
	/**
	 * null = No data (a source does not cover one of the two charities). 0 = none found.
	 * Otherwise the total over both matching methods; `trusteeEdges` keeps them apart.
	 */
	sharedTrustees: number | null;
	/** One edge per matching method: trustee ID (documented) first, then name match (inferred). */
	trusteeEdges: NetworkEdge[];
	commonFunders: number | null;
	funderEdge: NetworkEdge | null;
	hasLocation: boolean;
};

export const hasLatLng = (c: CharityRef | undefined) =>
	!!c && typeof c.lat === 'number' && typeof c.lng === 'number' && Number.isFinite(c.lat) && Number.isFinite(c.lng);

/** One row per peer (first-degree candidates), alphabetical: no ranking by connection count. */
export function peerRows(charityId: string, result: NetworkResult, peers: CharityRef[]): PeerRow[] {
	const centre = result.coverage[charityId];
	const direct = (id: string, type: RelationshipType) =>
		result.edges.filter(
			(e) => e.type === type && ((e.source === charityId && e.target === id) || (e.source === id && e.target === charityId))
		);
	const rank = (e: NetworkEdge) => (e.status === 'documented' ? 0 : e.status === 'calculated' ? 1 : 2);
	return peers
		.filter((p) => p.id !== charityId)
		.map((p): PeerRow => {
			const cov = result.coverage[p.id];
			const trusteeEdges = direct(p.id, 'shared_trustees').sort((a, b) => rank(a) - rank(b));
			const funderEdge = direct(p.id, 'common_funders')[0] ?? null;
			return {
				id: p.id,
				name: p.name,
				number: p.number,
				href: p.href,
				sharedTrustees:
					cov?.trustees && centre?.trustees !== false ? trusteeEdges.reduce((sum, e) => sum + e.count, 0) : null,
				trusteeEdges,
				commonFunders: cov?.grants && centre?.grants !== false ? (funderEdge?.count ?? 0) : null,
				funderEdge,
				hasLocation: hasLatLng(p)
			};
		})
		.sort((a, b) => a.name.localeCompare(b.name, 'en-GB'));
}

export type SecondDegreeRow = {
	id: string;
	name: string;
	inPeerSet: boolean;
	viaId: string;
	viaName: string;
	edge: NetworkEdge;
};

/** One row per edge that reaches a second-degree charity, grouped by the charity it is reached through. */
export function secondDegreeRows(result: NetworkResult, refs: Map<string, CharityRef>): SecondDegreeRow[] {
	const byId = new Map(result.nodes.map((n) => [n.id, n]));
	const rows: SecondDegreeRow[] = [];
	for (const e of result.edges) {
		const s = byId.get(e.source);
		const t = byId.get(e.target);
		if (!s || !t) continue;
		const [via, far] = s.degree === 1 && t.degree === 2 ? [s, t] : t.degree === 1 && s.degree === 2 ? [t, s] : [];
		if (!via || !far) continue;
		rows.push({
			id: far.id,
			name: nodeName(far, refs),
			inPeerSet: far.inPeerSet,
			viaId: via.id,
			viaName: nodeName(via, refs),
			edge: e
		});
	}
	return rows.sort((a, b) => a.viaName.localeCompare(b.viaName, 'en-GB') || a.name.localeCompare(b.name, 'en-GB'));
}

/** Plain-language summary used by the graph's accessible description. */
export function summaryText(result: NetworkResult): string {
	const first = result.nodes.filter((n) => n.degree === 1).length;
	const second = result.nodes.filter((n) => n.degree === 2).length;
	if (!first) return 'No connections found with charities in this peer set.';
	const one = `${first} ${first === 1 ? 'charity' : 'charities'} in this peer set connected directly`;
	const two = second ? `, and ${second} ${second === 1 ? 'charity' : 'charities'} connected through them` : '';
	return `${one}${two}.`;
}

// ---------------------------------------------------------------------------------------------
// Map layers
// ---------------------------------------------------------------------------------------------

/**
 * Line layers from this charity to directly connected peers that have a location, one layer per
 * relationship type. `from`/`to` are [lat, lng] (Leaflet order); weight is the count.
 * Returns [] when this charity has no location.
 */
export function buildNetworkLayers(
	charity: CharityRef,
	result: NetworkResult,
	refs: Map<string, CharityRef>
): LineLayer[] {
	if (!hasLatLng(charity)) return [];
	const from: [number, number] = [charity.lat as number, charity.lng as number];
	const first = new Set(result.nodes.filter((n) => n.degree === 1).map((n) => n.id));
	const layers: LineLayer[] = [];
	for (const type of ['shared_trustees', 'common_funders'] as const) {
		const lines: LineItem[] = [];
		for (const e of result.edges) {
			if (e.type !== type) continue;
			const other = e.source === charity.id ? e.target : e.target === charity.id ? e.source : null;
			if (!other || !first.has(other)) continue;
			const peer = refs.get(other);
			if (!peer || !hasLatLng(peer)) continue;
			const funders = e.funders?.length ? ` (${funderNames(e.funders)})` : '';
			const method = e.type === 'shared_trustees' && e.status === 'inferred' ? ', matched on names, may be different people' : '';
			lines.push({
				id: e.id,
				from,
				to: [peer.lat as number, peer.lng as number],
				weight: e.count,
				label: `${charity.name} to ${peer.name}: ${countText(type, e.count)}${funders}${method}. ${STATUS_LABELS[e.status]}. Each end is a registered address, not a service location.`,
				status: e.status
			});
		}
		if (!lines.length) continue;
		layers.push({
			id: `${OWNER}:${type}`,
			title: `Network: ${TYPE_LABELS[type].toLowerCase()}`,
			kind: 'lines',
			order: 50,
			color: TYPE_COLORS[type],
			lines,
			legend: [
				{
					label: `${TYPE_LABELS[type]} (line width = count; each end is a registered address, not a service location)`,
					swatch: 'line',
					color: TYPE_COLORS[type]
				}
			],
			provenance: [...result.provenance, LOCATION_PROVENANCE],
			illustrative: result.illustrative
		});
	}
	return layers;
}

/** Directly connected peers that cannot be drawn on the map because they have no location. */
export function unmappedCount(charityId: string, result: NetworkResult, refs: Map<string, CharityRef>): number {
	return result.nodes.filter((n) => n.degree === 1 && n.id !== charityId && !hasLatLng(refs.get(n.id))).length;
}
