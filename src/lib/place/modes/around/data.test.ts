import { describe, expect, it } from 'vitest';
import type { CharityRef } from '#lib/place/types.js';
import { fetchCharitiesNear, fetchCommunityAssetsNear, fetchServicesNear } from './data.js';
import { ASSET_TYPES, CENTRAL_LONDON, SERVICE_TYPES } from './logic.js';

const centre = { lat: 51.5, lng: -0.1 };

describe('illustrative assets and services', () => {
	it('stay within the radius, nearest first, and are all marked illustrative', async () => {
		const r = await fetchCommunityAssetsNear({ centre, radiusKm: 2 });
		expect(r.items.length).toBeGreaterThan(10);
		expect(r.items.every((i) => i.illustrative && i.distanceKm! <= 2)).toBe(true);
		const d = r.items.map((i) => i.distanceKm!);
		expect([...d].sort((a, b) => a - b)).toEqual(d);
		expect(r.provenance.every((p) => p.evidence_type === 'illustrative')).toBe(true);
		const types = new Set(ASSET_TYPES.map((t) => t.id));
		expect(r.items.every((i) => types.has(i.type))).toBe(true);
	});

	it('are stable: a smaller radius returns a subset of a larger one', async () => {
		const small = await fetchCommunityAssetsNear({ centre, radiusKm: 1 });
		const big = await fetchCommunityAssetsNear({ centre, radiusKm: 3 });
		const bigIds = new Set(big.items.map((i) => i.id));
		expect(small.items.every((i) => bigIds.has(i.id))).toBe(true);
		const again = await fetchCommunityAssetsNear({ centre, radiusKm: 1 });
		expect(again.items).toEqual(small.items);
	});

	it('respects the limit and reports truncation', async () => {
		const r = await fetchCommunityAssetsNear({ centre, radiusKm: 3, limit: 5 });
		expect(r.items).toHaveLength(5);
		expect(r.truncated).toBe(true);
		expect(r.total).toBeGreaterThan(5);
	});

	it('labels services as Open Sessions service locations', async () => {
		const r = await fetchServicesNear({ centre: CENTRAL_LONDON, radiusKm: 3 });
		expect(r.items.length).toBeGreaterThan(0);
		const types = new Set(SERVICE_TYPES.map((t) => t.id));
		for (const i of r.items) {
			expect(types.has(i.type)).toBe(true);
			expect(i.locationKind).toBe('service_location');
			expect(i.sourceLabel).toBe('Open Sessions');
		}
		expect(r.provenance[0].publisher).toBe('Open Sessions');
	});
});

describe('fetchCharitiesNear', () => {
	const ref = (id: string, lat: number | null, lng: number | null): CharityRef => ({
		id,
		name: `Charity ${id}`,
		number: id,
		lat,
		lng
	});

	it('keeps real focus and peers as registered addresses and counts the rest', async () => {
		const r = await fetchCharitiesNear(
			{ centre, radiusKm: 2 },
			{
				focus: ref('f', 51.501, -0.1),
				peers: [
					ref('p1', 51.505, -0.1),
					ref('far', 52.5, -1.9),
					ref('nogeo', null, null),
					ref('f', 51.501, -0.1)
				]
			}
		);
		const real = r.items.filter((i) => !i.illustrative);
		expect(real.map((i) => [i.id, i.type])).toEqual([
			['charity-f', 'focus'],
			['charity-p1', 'peer']
		]);
		expect(
			real.every(
				(i) => i.locationKind === 'registered_address' && i.sourceLabel === 'Charity register'
			)
		).toBe(true);
		expect(r.outsideRadius).toBe(1);
		expect(r.unmapped).toBe(1);
		expect(r.items.some((i) => i.illustrative && i.type === 'local_charity')).toBe(true);
		expect(r.provenance.map((p) => p.evidence_type)).toEqual([
			'registered_address',
			'illustrative'
		]);
	});

	it('never lets illustrative charities push real ones out of the limit', async () => {
		const r = await fetchCharitiesNear(
			{ centre, radiusKm: 3, limit: 2 },
			{ focus: ref('f', 51.52, -0.1), peers: [ref('p', 51.51, -0.1)] }
		);
		expect(r.items.map((i) => i.illustrative)).toEqual([false, false]);
		expect(r.truncated).toBe(true);
	});
});
