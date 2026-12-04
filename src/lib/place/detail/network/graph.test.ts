import { describe, expect, it } from 'vitest';
import type { CharityRef } from '../../types.js';
import type { NetworkResult } from './data.js';
import {
	GRAPH_SIZE,
	NO_DATA,
	buildNetworkLayers,
	countText,
	edgeWidth,
	funderNames,
	funderText,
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

/** Hand-built fixture so the layout and table logic is tested independently of the data loaders. */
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
		{ id: 'st:c0:p1', source: 'c0', target: 'p1', type: 'shared_trustees', count: 2, method: 'trustee_id', status: 'documented', evidence: 'ids', illustrative: false },
		{
			id: 'cf:c0:p1',
			source: 'c0',
			target: 'p1',
			type: 'common_funders',
			count: 1,
			funders: [{ id: 'f1', name: 'Funder One', a: { grants: 2, amountGbp: 2000 }, b: { grants: 1, amountGbp: 500 } }],
			status: 'documented',
			evidence: 'grants',
			illustrative: false
		},
		{ id: 'st:c0:p2', source: 'c0', target: 'p2', type: 'shared_trustees', count: 1, method: 'trustee_id', status: 'documented', evidence: 'register', illustrative: false },
		{ id: 'stn:c0:p2', source: 'c0', target: 'p2', type: 'shared_trustees', count: 2, method: 'name_match', status: 'inferred', evidence: 'names', illustrative: false },
		{ id: 'st:c0:p3', source: 'c0', target: 'p3', type: 'shared_trustees', count: 3, method: 'name_match', status: 'inferred', evidence: 'names', illustrative: false },
		{ id: 'st:p1:p4', source: 'p1', target: 'p4', type: 'shared_trustees', count: 1, method: 'trustee_id', status: 'documented', evidence: 'ids', illustrative: false },
		{ id: 'st:p2:x1', source: 'p2', target: 'x1', type: 'shared_trustees', count: 1, method: 'name_match', status: 'inferred', evidence: 'names', illustrative: false }
	],
	coverage: {
		c0: { trustees: true, grants: true },
		p1: { trustees: true, grants: true },
		p2: { trustees: true, grants: false },
		p3: { trustees: true, grants: true },
		p4: { trustees: true, grants: true }
	},
	period: { window: '5y', from: '2021-12-05', to: '2026-12-04' },
	trusteesAsOf: '2026-12-04',
	outsideDirect: 0,
	outsideNotShown: 0,
	provenance: [],
	illustrative: false
};

describe('countText', () => {
	it('keeps No data distinct from zero and pluralises', () => {
		expect(countText('shared_trustees', null)).toBe(NO_DATA);
		expect(countText('shared_trustees', 0)).toBe('0 shared trustees');
		expect(countText('shared_trustees', 1)).toBe('1 shared trustee');
		expect(countText('common_funders', 3)).toBe('3 common funders');
	});
});

describe('funder wording', () => {
	const f = { id: 'f1', name: 'Funder One', a: { grants: 2, amountGbp: 2000 }, b: { grants: 1, amountGbp: 500 } };

	it('names the funder (an organisation) with each side\'s grant count', () => {
		expect(funderText(f, 'this charity', 'Bravo Trust')).toBe('Funder One: 2 grants to this charity, 1 to Bravo Trust');
		expect(funderText({ ...f, a: { grants: 1, amountGbp: 1 } }, 'A', 'B')).toBe('Funder One: 1 grant to A, 1 to B');
	});

	it('shortens long funder lists', () => {
		const many = Array.from({ length: 7 }, (_, i) => ({ ...f, id: `f${i}`, name: `F${i}` }));
		expect(funderNames(many)).toBe('F0, F1, F2, F3, F4 and 2 more');
		expect(funderNames([f])).toBe('Funder One');
		expect(funderNames(undefined)).toBe('');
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

	it('draws every edge, with two edges between one pair drawn apart', () => {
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
		expect(alpha.sharedTrustees).toBe(3);
		expect(alpha.commonFunders).toBeNull();
		const delta = rows.find((r) => r.id === 'p4')!;
		expect(delta.sharedTrustees).toBe(0);
		expect(delta.commonFunders).toBe(0);
	});

	it('keeps trustee-ID and name-match links apart, trustee ID first', () => {
		const alpha = rows.find((r) => r.id === 'p2')!;
		expect(alpha.trusteeEdges.map((e) => [e.method, e.status, e.count])).toEqual([
			['trustee_id', 'documented', 1],
			['name_match', 'inferred', 2]
		]);
		const bravo = rows.find((r) => r.id === 'p1')!;
		expect(bravo.funderEdge?.funders?.[0].name).toBe('Funder One');
		expect(rows.find((r) => r.id === 'p4')!.trusteeEdges).toEqual([]);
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
	it('draws real lines from this charity to located first-degree peers, weight = count', () => {
		const layers = buildNetworkLayers(charity, fixture, refs);
		expect(layers.map((l) => l.id)).toEqual(['network:shared_trustees', 'network:common_funders']);
		const trustees = layers[0];
		expect(trustees.kind).toBe('lines');
		expect(trustees.illustrative).toBe(false);
		expect((trustees.provenance as { evidence_type: string }[]).some((p) => p.evidence_type === 'illustrative')).toBe(false);
		// p3 has no location; p4 is second degree. p2 has one line per matching method.
		expect(trustees.lines.map((l) => l.id).sort()).toEqual(['st:c0:p1', 'st:c0:p2', 'stn:c0:p2']);
		const p1 = trustees.lines.find((l) => l.id === 'st:c0:p1')!;
		expect(p1.from).toEqual([51.5, -0.1]);
		expect(p1.to).toEqual([51.51, -0.11]);
		expect(p1.weight).toBe(2);
		expect(p1.status).toBe('documented');
		expect(p1.label).toContain('registered address, not a service location');
		expect(trustees.lines.find((l) => l.id === 'stn:c0:p2')!.label).toContain('may be different people');
		expect(layers[1].lines[0].label).toContain('Funder One');
		expect(trustees.legend?.[0].label).toContain('registered address, not a service location');
		expect(unmappedCount('c0', fixture, refs)).toBe(1);
	});

	it('returns no layers when this charity has no location', () => {
		expect(buildNetworkLayers({ ...charity, lat: null, lng: null }, fixture, refs)).toEqual([]);
	});
});
