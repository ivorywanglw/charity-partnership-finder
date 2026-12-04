import type { FeatureCollection } from 'geojson';
import { describe, expect, it } from 'vitest';
import boroughManifest from '../published/layers/london-boroughs-2021.json';
import type { LayerManifestEntry } from '../manifest.js';
import type { LineLayer, PointLayer, PolygonLayer } from '../types.js';
import { ILLUSTRATIVE } from '../fake.js';
import { boroughBoundaryLayer } from './boundary.js';
import { buildPlaceContext, toCharityRef } from './context.js';
import { CATEGORY_PALETTE, categoryColors, clusterSize, gridCluster, lineDash, lineWidth } from './style.js';
import { layerTable, NO_DATA } from './table.js';

describe('boroughBoundaryLayer', () => {
	it('builds a selectable borough layer from the published manifest', () => {
		const layer = boroughBoundaryLayer([boroughManifest as LayerManifestEntry]);
		expect(layer).not.toBeNull();
		expect(layer).toMatchObject({
			id: 'shell:london-boroughs-2021',
			kind: 'polygon',
			url: '/place/layers/london-boroughs-2021.geojson',
			featureIdProperty: 'code',
			labelProperty: 'name',
			level: 'borough',
			selectable: true,
			order: 10
		});
		expect(layer?.illustrative).toBeFalsy();
		expect(layer?.provenance).toMatchObject({ evidence_type: 'reference_geography' });
	});

	it('is found through the registry by default and is null when not published', () => {
		expect(boroughBoundaryLayer()?.id).toBe('shell:london-boroughs-2021');
		expect(boroughBoundaryLayer([])).toBeNull();
	});
});

describe('buildPlaceContext', () => {
	it('maps focus, peers, origin, purpose and converts miles to km', () => {
		const ctx = buildPlaceContext({
			focus: {
				id: 'ew-1',
				name: 'Focus',
				number: '1',
				lat: 51.5,
				lng: -0.1,
				postcode: 'E2 7DG',
				href: 'https://example.org/1',
				description: 'Youth work'
			},
			peers: [
				{ id: 'ew-2', name: 'Peer', number: '2', lat: null, lng: null, postcode: null, purpose: 'Food' }
			],
			origin: { lat: 51.52, lng: -0.06, postcode: 'E2 7DG' },
			query: '  youth  ',
			radiusMiles: 5
		});
		expect(ctx.focus).toEqual({
			id: 'ew-1',
			name: 'Focus',
			number: '1',
			lat: 51.5,
			lng: -0.1,
			postcode: 'E2 7DG',
			href: 'https://example.org/1',
			purpose: 'Youth work'
		});
		expect(ctx.peers).toEqual([
			{ id: 'ew-2', name: 'Peer', number: '2', lat: null, lng: null, postcode: null, purpose: 'Food' }
		]);
		expect(ctx.origin).toEqual({ lat: 51.52, lng: -0.06, postcode: 'E2 7DG' });
		expect(ctx.purpose).toBe('youth');
		expect(ctx.radiusKm).toBe(8);
	});

	it('handles an idle workspace', () => {
		expect(buildPlaceContext({ focus: null, peers: undefined, origin: null, radiusMiles: null })).toEqual({
			focus: null,
			peers: [],
			origin: null,
			purpose: '',
			radiusKm: null
		});
	});

	it('drops non-finite coordinates', () => {
		expect(toCharityRef({ id: 'a', name: 'A', number: '1', lat: Number.NaN, lng: 2 })).toMatchObject({
			lat: null,
			lng: 2
		});
	});
});

describe('style helpers', () => {
	it('keeps given category colours and fills the rest from the palette', () => {
		expect(categoryColors(['school', 'gp', 'school', 'library'], { gp: '#123456' })).toEqual({
			school: CATEGORY_PALETTE[0],
			gp: '#123456',
			library: CATEGORY_PALETTE[1]
		});
	});

	it('scales line width with weight, capped, and never below the base', () => {
		expect(lineWidth(0)).toBe(1.5);
		expect(lineWidth(-3)).toBe(1.5);
		expect(lineWidth(4)).toBeGreaterThan(lineWidth(1));
		expect(lineWidth(10_000)).toBe(8.5);
	});

	it('dashes inferred lines and keeps documented lines solid', () => {
		expect(lineDash('inferred')).toBeTruthy();
		expect(lineDash('calculated')).toBeTruthy();
		expect(lineDash('calculated')).not.toBe(lineDash('inferred'));
		expect(lineDash('documented')).toBeUndefined();
	});

	it('clusters points that share a grid cell and keeps singles apart', () => {
		const pts = [
			{ id: 'a', lat: 0, lng: 0 },
			{ id: 'b', lat: 0, lng: 10 },
			{ id: 'c', lat: 0, lng: 100 },
			{ id: 'd', lat: Number.NaN, lng: 0 }
		];
		// Fake projection: 1 degree = 1 px.
		const clusters = gridCluster(pts, (lat, lng) => ({ x: lng, y: lat }), 56);
		expect(clusters.map((c) => c.items.map((i) => i.id))).toEqual([['a', 'b'], ['c']]);
		expect(clusters[0]).toMatchObject({ lat: 0, lng: 5 });
		expect(clusterSize(2)).toBeLessThan(clusterSize(500));
		expect(clusterSize(1_000_000)).toBe(48);
	});
});

describe('layerTable', () => {
	const base = { title: 'T', provenance: ILLUSTRATIVE, illustrative: true };

	it('lists polygon features by name with "No data" for missing values (never 0)', () => {
		const layer: PolygonLayer = {
			...base,
			id: 'needs:x',
			kind: 'polygon',
			featureIdProperty: 'code',
			labelProperty: 'name',
			style: {},
			tooltipByCode: { B: '12.0% (120 of 1,000)', C: '0.0% (0 of 900)' }
		};
		const fc: FeatureCollection = {
			type: 'FeatureCollection',
			features: ['C', 'A', 'B', 'B'].map((code) => ({
				type: 'Feature',
				geometry: { type: 'Point', coordinates: [0, 0] },
				properties: { code, name: `Area ${code}` }
			}))
		};
		const t = layerTable(layer, fc);
		expect(t.columns).toEqual(['Area', 'Code', 'Value']);
		expect(t.rows).toEqual([
			['Area A', 'A', NO_DATA],
			['Area B', 'B', '12.0% (120 of 1,000)'],
			['Area C', 'C', '0.0% (0 of 900)']
		]);
	});

	it('falls back to codes when the geometry is not loaded', () => {
		const layer: PolygonLayer = {
			...base,
			id: 'p',
			kind: 'polygon',
			featureIdProperty: 'code',
			style: {},
			fillByCode: { Z: '#000' }
		};
		expect(layerTable(layer).rows).toEqual([['Z', 'Z']]);
	});

	it('lists points with the caveat as a note', () => {
		const layer: PointLayer = {
			...base,
			id: 'around:charities',
			kind: 'points',
			caveat: 'Registered address, not a service location',
			points: [
				{ id: '2', lat: 0, lng: 0, label: 'Beta', category: 'community_centre' },
				{ id: '1', lat: 0, lng: 0, label: 'Alpha', category: 'school', detail: 'Primary' }
			]
		};
		const t = layerTable(layer);
		expect(t.rows).toEqual([
			['Alpha', 'school', 'Primary'],
			['Beta', 'community centre', '']
		]);
		expect(t.note).toBe('Registered address, not a service location');
	});

	it('lists lines with counts and status only', () => {
		const layer: LineLayer = {
			...base,
			id: 'network:lines',
			kind: 'lines',
			lines: [
				{ id: 'a', from: [0, 0], to: [1, 1], weight: 1, label: 'A to B', status: 'inferred' },
				{ id: 'b', from: [0, 0], to: [1, 1], weight: 3, label: 'A to C', status: 'documented' }
			]
		};
		expect(layerTable(layer)).toEqual({
			columns: ['Connection', 'Count', 'Status'],
			rows: [
				['A to C', '3', 'Documented'],
				['A to B', '1', 'Inferred']
			]
		});
	});
});
