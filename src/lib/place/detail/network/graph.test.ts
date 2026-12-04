import { describe, expect, it } from 'vitest';
import type { CharityRef } from '../../types.js';
import { DEFAULT_YEARS, getNetwork, grantPeriod, type NetworkResult } from './data.js';
import {
	GRAPH_SIZE,
	NO_DATA,
	buildNetworkLayers,
	countText,
	edgeWidth,
	peerRows,
	radialLayout,
	secondDegreeRows,
	shortLabel,
	summaryText,
	unmappedCount
} from './graph.js';

const charity: CharityRef = { id: 'c0', name: 'Centre Charity', number: '1000000', lat: 51.5, lng: -0.1 };
const peers: CharityRef[] = [
	{ id: 'p1', name: 'Bravo Trust', number: '1000001', lat: 51.51, lng: -0.11 },
	{ id: 'p2', name: 'Alpha Fund', number: '1000002', lat: 51.52, lng: -0.12 },
	{ id: 'p3', name: 'Charlie Club', number: '1000003', lat: null, lng: null },
	{ id: 'p4', name: 'Delta Aid', number: '1000004', lat: 51.49, lng: -0.09 }
];
const refs = new Map([charity, ...peers].map((r) => [r.id, r]));

/** Hand-built fixture so the logic is tested independently of the fake generator. */
const fixture: NetworkResult = {
	charityId: 'c0',
	nodes: [
		{ id: 'c0', name: null, number: null, degree: 0, inPeerSet: false },
		{ id: 'p1', name: null, number: null, degree: 1, inPeerSet: true },
		{ id: 'p2', name: null, number: null, degree: 1, inPeerSet: true },
		{ id: 'p3', name: null, number: null, degree: 1, inPeerSet: true },
		{ id: 'p4', name: null, number: null, degree: 2, inPeerSet: true },
		{ id: 'x1', name: 'Outside One', number: null, degree: 2, inPeerSet: false }
	],
	edges: [
		{ id: 'st:c0:p1', source: 'c0', target: 'p1', type: 'shared_trustees', count: 2, status: 'calculated', evidence: 'ids', illustrative: true },
		{
			id: 'cf:c0:p1',
			source: 'c0',
			target: 'p1',
			type: 'common_funders',
			count: 1,
			funders: [{ id: 'f1', name: 'Funder One' }],
			status: 'calculated',
			evidence: 'grants',
			illustrative: true
		},
		{ id: 'st:c0:p2', source: 'c0', target: 'p2', type: 'shared_trustees', count: 1, status: 'documented', evidence: 'register', illustrative: true },
		{ id: 'st:c0:p3', source: 'c0', target: 'p3', type: 'shared_trustees', count: 3, status: 'inferred', evidence: 'names', illustrative: true },
		{ id: 'st:p1:p4', source: 'p1', target: 'p4', type: 'shared_trustees', count: 1, status: 'calculated', evidence: 'ids', illustrative: true },
		{ id: 'st:p2:x1', source: 'p2', target: 'x1', type: 'shared_trustees', count: 1, status: 'inferred', evidence: 'names', illustrative: true }
	],
	coverage: {
		c0: { trustees: true, grants: true },
		p1: { trustees: true, grants: true },
		p2: { trustees: true, grants: false },
		p3: { trustees: true, grants: true },
		p4: { trustees: true, grants: true }
	},
	period: grantPeriod(5),
	trusteesAsOf: '2026-11-30',
	provenance: [],
	illustrative: true
};

describe('countText', () => {
	it('keeps No data distinct from zero and pluralises', () => {
		expect(countText('shared_trustees', null)).toBe(NO_DATA);
		expect(countText('shared_trustees', 0)).toBe('0 shared trustees');
		expect(countText('shared_trustees', 1)).toBe('1 shared trustee');
		expect(countText('common_funders', 3)).toBe('3 common funders');
	});
});

describe('shortLabel and edgeWidth', () => {
	it('truncates long names and caps width', () => {
		expect(shortLabel('Short')).toBe('Short');
		expect(shortLabel('A very long charity name indeed', 10)).toHaveLength(10);
		expect(edgeWidth(1)).toBeLessThan(edgeWidth(3));
		expect(edgeWidth(50)).toBe(6.25);
	});
});

describe('radialLayout', () => {
	const layout = radialLayout(fixture);

	it('puts this charity in the centre and first degree on the inner ring', () => {
		const centre = layout.nodes.find((n) => n.id === 'c0')!;
		expect(centre.x).toBeCloseTo(GRAPH_SIZE.width / 2);
		expect(centre.y).toBeCloseTo(GRAPH_SIZE.height / 2);
		for (const n of layout.nodes.filter((n) => n.degree === 1)) {
			expect(Math.hypot(n.x - layout.cx, n.y - layout.cy)).toBeCloseTo(GRAPH_SIZE.r1);
		}
		for (const n of layout.nodes.filter((n) => n.degree === 2)) {
			expect(Math.hypot(n.x - layout.cx, n.y - layout.cy)).toBeCloseTo(GRAPH_SIZE.r2);
		}
	});

	it('places a second-degree node next to the charity it is linked through', () => {
		const p1 = layout.nodes.find((n) => n.id === 'p1')!;
		const p4 = layout.nodes.find((n) => n.id === 'p4')!;
		expect(Math.abs(p4.angle - p1.angle)).toBeLessThan(0.3);
	});

	it('draws every edge, with two relationship types between one pair drawn apart', () => {
		expect(layout.edges).toHaveLength(fixture.edges.length);
		const a = layout.edges.find((e) => e.id === 'st:c0:p1')!;
		const b = layout.edges.find((e) => e.id === 'cf:c0:p1')!;
		expect(Math.hypot(a.x1 - b.x1, a.y1 - b.y1)).toBeGreaterThan(1);
		expect(layout.edges.find((e) => e.id === 'st:p1:p4')!.degree).toBe(2);
	});
});

describe('peerRows', () => {
	const rows = peerRows('c0', fixture, peers);

	it('lists every peer alphabetically, not by connection count', () => {
		expect(rows.map((r) => r.name)).toEqual(['Alpha Fund', 'Bravo Trust', 'Charlie Club', 'Delta Aid']);
	});

	it('separates No data (null) from none found (0)', () => {
		const alpha = rows.find((r) => r.id === 'p2')!;
		expect(alpha.sharedTrustees).toBe(1);
		expect(alpha.commonFunders).toBeNull();
		const delta = rows.find((r) => r.id === 'p4')!;
		expect(delta.sharedTrustees).toBe(0);
		expect(delta.commonFunders).toBe(0);
	});

	it('shows No data for every peer when this charity is not covered', () => {
		const uncovered = { ...fixture, coverage: { ...fixture.coverage, c0: { trustees: false, grants: true } } };
		expect(peerRows('c0', uncovered, peers).every((r) => r.sharedTrustees === null)).toBe(true);
	});
});

describe('secondDegreeRows and summaryText', () => {
	it('names the charity each second-degree link goes through', () => {
		const rows = secondDegreeRows(fixture, refs);
		expect(rows).toHaveLength(2);
		expect(rows.find((r) => r.id === 'p4')!.viaName).toBe('Bravo Trust');
		expect(rows.find((r) => r.id === 'x1')!.name).toBe('Outside One');
	});

	it('summarises counts of charities only', () => {
		expect(summaryText(fixture)).toBe(
			'3 charities in this peer set connected directly, and 2 charities connected through them.'
		);
	});
});

describe('buildNetworkLayers', () => {
	it('draws illustrative lines from this charity to located first-degree peers, weight = count', () => {
		const layers = buildNetworkLayers(charity, fixture, refs);
		expect(layers.map((l) => l.id)).toEqual(['network:shared_trustees', 'network:common_funders']);
		const trustees = layers[0];
		expect(trustees.kind).toBe('lines');
		expect(trustees.illustrative).toBe(true);
		// p3 has no location; p4 is second degree.
		expect(trustees.lines.map((l) => l.id).sort()).toEqual(['st:c0:p1', 'st:c0:p2']);
		const p1 = trustees.lines.find((l) => l.id === 'st:c0:p1')!;
		expect(p1.from).toEqual([51.5, -0.1]);
		expect(p1.to).toEqual([51.51, -0.11]);
		expect(p1.weight).toBe(2);
		expect(p1.status).toBe('calculated');
		expect(layers[1].lines[0].label).toContain('Funder One');
		expect(unmappedCount('c0', fixture, refs)).toBe(1);
	});

	it('returns no layers when this charity has no location', () => {
		expect(buildNetworkLayers({ ...charity, lat: null, lng: null }, fixture, refs)).toEqual([]);
	});
});

describe('getNetwork (illustrative)', () => {
	const ids = Array.from({ length: 24 }, (_, i) => `peer-${i}`);

	it('is deterministic, marked illustrative and never returns the charity as its own peer', async () => {
		const a = await getNetwork('focus-1', [...ids, 'focus-1']);
		const b = await getNetwork('focus-1', ids);
		expect(a).toEqual(b);
		expect(a.illustrative).toBe(true);
		expect(a.provenance[0].evidence_type).toBe('illustrative');
		expect(a.period.years).toBe(DEFAULT_YEARS);
		expect(a.nodes.filter((n) => n.id === 'focus-1')).toEqual([{ id: 'focus-1', name: null, number: null, degree: 0, inPeerSet: false }]);
	});

	it('returns only positive counts, valid statuses and edges between known nodes', async () => {
		const r = await getNetwork('focus-2', ids);
		const known = new Set(r.nodes.map((n) => n.id));
		expect(r.edges.length).toBeGreaterThan(0);
		for (const e of r.edges) {
			expect(e.count).toBeGreaterThan(0);
			expect(['documented', 'calculated', 'inferred']).toContain(e.status);
			expect(known.has(e.source) && known.has(e.target)).toBe(true);
			expect(e.evidence.length).toBeGreaterThan(0);
			if (e.type === 'common_funders') expect(e.funders).toHaveLength(e.count);
			else expect(e.funders).toBeUndefined();
		}
	});

	it('never carries trustee names or IDs', async () => {
		const r = await getNetwork('focus-3', ids);
		const text = JSON.stringify(r).toLowerCase();
		expect(text).not.toMatch(/trustee_?id|trusteename|"trustees":\s*\[/);
	});

	it('finds more (never fewer) common funders as the grant period widens', async () => {
		const count = (r: NetworkResult) => r.edges.filter((e) => e.type === 'common_funders' && e.source === 'focus-4').length;
		const three = await getNetwork('focus-4', ids, { years: 3 });
		const ten = await getNetwork('focus-4', ids, { years: 10 });
		expect(count(ten)).toBeGreaterThanOrEqual(count(three));
		expect(ten.period.from < three.period.from).toBe(true);
	});
});
