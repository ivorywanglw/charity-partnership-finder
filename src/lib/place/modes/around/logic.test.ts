import { describe, expect, it } from 'vitest';
import type { PointLayer, PolygonLayer } from '#lib/place/types.js';
import {
	ASSET_TYPES,
	buildLayers,
	CENTRAL_LONDON,
	circlePolygon,
	countByType,
	DEFAULT_RADIUS_KM,
	filterByText,
	filterItems,
	formatKm,
	haversineKm,
	radiusOptions,
	REGISTERED_ADDRESS_CAVEAT,
	resolveCentre,
	resolveRadiusKm,
	sortItems,
	type AroundItem
} from './logic.js';
import {
	ILLUSTRATIVE_ASSETS,
	ILLUSTRATIVE_LOCAL_CHARITIES,
	ILLUSTRATIVE_SERVICES,
	registeredAddressProvenance
} from './data.js';

const item = (over: Partial<AroundItem>): AroundItem => ({
	id: 'x',
	group: 'assets',
	type: 'library',
	name: 'Sample library A1',
	lat: 51.5,
	lng: -0.1,
	distanceKm: 1,
	locationKind: 'asset_location',
	operator: 'Local authority',
	illustrative: true,
	sourceLabel: 'Illustrative',
	...over
});

describe('resolveCentre', () => {
	const focus = { id: 'f', name: 'Focus Trust', number: '1', lat: 51.45, lng: -0.05 };
	it('prefers the searched origin', () => {
		const c = resolveCentre({ origin: { lat: 51.6, lng: -0.2, postcode: 'N1 1AA' }, focus });
		expect(c).toMatchObject({ lat: 51.6, lng: -0.2, source: 'origin', label: 'N1 1AA' });
	});
	it('falls back to the focus charity registered address', () => {
		const c = resolveCentre({ origin: null, focus });
		expect(c).toMatchObject({ lat: 51.45, lng: -0.05, source: 'focus' });
		expect(c.label).toContain('registered address');
	});
	it('falls back to central London when nothing has coordinates', () => {
		const c = resolveCentre({ origin: null, focus: { ...focus, lat: null, lng: null } });
		expect(c).toMatchObject({ ...CENTRAL_LONDON, source: 'default' });
	});
});

describe('radius', () => {
	it('uses the URL override, then the workspace radius, then the default', () => {
		expect(resolveRadiusKm('5', 8)).toBe(5);
		expect(resolveRadiusKm(undefined, 8)).toBe(8);
		expect(resolveRadiusKm('nonsense', null)).toBe(DEFAULT_RADIUS_KM);
		expect(resolveRadiusKm('-1', 0)).toBe(DEFAULT_RADIUS_KM);
	});
	it('marks the workspace radius among the chips', () => {
		const opts = radiusOptions(8.05);
		expect(opts.map((o) => o.km)).toEqual([0.5, 1, 2, 5, 8.05]);
		expect(opts.filter((o) => o.fromWorkspace).map((o) => o.km)).toEqual([8.05]);
		expect(
			radiusOptions(2)
				.filter((o) => o.fromWorkspace)
				.map((o) => o.km)
		).toEqual([2]);
		expect(radiusOptions(null).some((o) => o.fromWorkspace)).toBe(false);
	});
});

describe('formatKm and haversineKm', () => {
	it('shows No data for missing distances, never zero', () => {
		expect(formatKm(null)).toBe('No data');
		expect(formatKm(0)).toBe('<0.1 km');
		expect(formatKm(1.26)).toBe('1.3 km');
		expect(formatKm(12.4)).toBe('12 km');
	});
	it('measures about 1 km for 0.009 degrees of latitude', () => {
		expect(haversineKm({ lat: 51.5, lng: 0 }, { lat: 51.509, lng: 0 })).toBeCloseTo(1.0, 1);
	});
});

describe('filtering and counting', () => {
	const items = [
		item({ id: 'a', type: 'library', name: 'Sample library A' }),
		item({ id: 'b', type: 'school', name: 'Sample school B', operator: null }),
		item({
			id: 'c',
			group: 'services',
			type: 'swimming',
			name: 'Sample swimming session C',
			sourceLabel: 'Open Sessions'
		}),
		item({
			id: 'd',
			group: 'charities',
			type: 'peer',
			name: 'Real Peer',
			illustrative: false,
			sourceLabel: 'Charity register'
		})
	];
	it('filters by group, hidden type and text', () => {
		const groups = { charities: true, assets: true, services: true };
		expect(filterItems(items, { groups, hiddenTypes: [], text: '' })).toHaveLength(4);
		expect(
			filterItems(items, { groups: { ...groups, assets: false }, hiddenTypes: [], text: '' }).map(
				(i) => i.id
			)
		).toEqual(['c', 'd']);
		expect(
			filterItems(items, { groups, hiddenTypes: ['school'], text: '' }).map((i) => i.id)
		).toEqual(['a', 'c', 'd']);
		expect(
			filterItems(items, { groups, hiddenTypes: [], text: 'open sessions' }).map((i) => i.id)
		).toEqual(['c']);
		expect(filterByText(items, 'LIBRARY').map((i) => i.id)).toEqual(['a']);
	});
	it('counts every known type, with explicit zeros', () => {
		const counts = countByType(items);
		expect(counts.library).toBe(1);
		expect(counts.care_home).toBe(0);
		expect(Object.keys(counts)).toEqual(expect.arrayContaining(ASSET_TYPES.map((t) => t.id)));
	});
	it('sorts with missing distances last in both directions', () => {
		const rows = [
			item({ id: '1', distanceKm: 2 }),
			item({ id: '2', distanceKm: null }),
			item({ id: '3', distanceKm: 0.5 })
		];
		expect(sortItems(rows, 'distance', 'asc').map((i) => i.id)).toEqual(['3', '1', '2']);
		expect(sortItems(rows, 'distance', 'desc').map((i) => i.id)).toEqual(['1', '3', '2']);
	});
});

describe('buildLayers', () => {
	const provenance = {
		registered: registeredAddressProvenance('2026-12-04'),
		localCharities: ILLUSTRATIVE_LOCAL_CHARITIES,
		assets: ILLUSTRATIVE_ASSETS,
		services: ILLUSTRATIVE_SERVICES
	};
	const items = [
		item({ id: 'a', type: 'library' }),
		item({
			id: 's',
			group: 'services',
			type: 'swimming',
			locationKind: 'service_location',
			sourceLabel: 'Open Sessions'
		}),
		item({
			id: 'l',
			group: 'charities',
			type: 'local_charity',
			locationKind: 'registered_address'
		}),
		item({
			id: 'p',
			group: 'charities',
			type: 'peer',
			illustrative: false,
			locationKind: 'registered_address',
			href: 'https://example.org'
		})
	];
	const layers = buildLayers({ centre: CENTRAL_LONDON, radiusKm: 2, items, provenance });
	const byId = Object.fromEntries(layers.map((l) => [l.id, l]));

	it('publishes clustered, categorised point layers with ids prefixed by the owner', () => {
		expect(layers.map((l) => l.id)).toEqual([
			'around:radius',
			'around:assets',
			'around:services',
			'around:charities-local',
			'around:charities'
		]);
		for (const l of layers.filter((l): l is PointLayer => l.kind === 'points')) {
			expect(l.cluster).toBe(true);
			expect(l.colorByCategory).toBeTruthy();
			for (const p of l.points) expect(l.colorByCategory?.[p.category]).toBeTruthy();
		}
	});
	it('marks illustrative layers and keeps real registered addresses unmarked but caveated', () => {
		expect(byId['around:assets'].illustrative).toBe(true);
		expect(byId['around:services'].illustrative).toBe(true);
		expect(byId['around:charities-local'].illustrative).toBe(true);
		const real = byId['around:charities'] as PointLayer;
		expect(real.illustrative).toBe(false);
		expect(real.caveat).toBe(REGISTERED_ADDRESS_CAVEAT);
		expect(real.points[0].href).toBe('https://example.org');
		expect((byId['around:services'] as PointLayer).caveat).toMatch(/service location/i);
	});
	it('shows unknown operators as No data in popups', () => {
		const l = buildLayers({
			centre: CENTRAL_LONDON,
			radiusKm: 2,
			items: [item({ operator: null })],
			provenance
		});
		expect((l[1] as PointLayer).points[0].detail).toContain('Run by: No data');
	});
	it('publishes no point layer for an empty group', () => {
		const l = buildLayers({ centre: CENTRAL_LONDON, radiusKm: 2, items: [], provenance });
		expect(l.map((x) => x.id)).toEqual(['around:radius']);
	});
	it('draws the radius as a closed ring of the right size', () => {
		const fc = circlePolygon(CENTRAL_LONDON, 2, 32);
		const ring = fc.features[0].geometry.coordinates[0];
		expect(ring[0]).toEqual(ring[ring.length - 1]);
		for (const [lng, lat] of ring)
			expect(haversineKm(CENTRAL_LONDON, { lat, lng })).toBeCloseTo(2, 1);
		expect((byId['around:radius'] as PolygonLayer).data?.features).toHaveLength(1);
	});
});
