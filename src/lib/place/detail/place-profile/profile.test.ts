import { describe, expect, it } from 'vitest';
import boroughBoundary from '../../published/layers/london-boroughs-2021.json';
import { LONDON_BOROUGHS } from '../../boroughs.js';
import type { LayerManifestEntry } from '../../manifest.js';
import type { CharityRef } from '../../types.js';
import { getAreasOfOperation, getPlaceProfile, getServices, AREAS_PROVENANCE } from './data.js';
import {
	AREAS_LAYER_ID,
	DECLARED_COLOR,
	NO_DATA,
	OWNER,
	areaRows,
	buildAreasLayer,
	coverage,
	declaredBoroughCodes,
	listJoin,
	summariseSchedule,
	type DeclaredAreas
} from './profile.js';

const boundary = boroughBoundary as LayerManifestEntry;
const hackney = { code: 'E09000012', name: 'Hackney' };
const camden = { code: 'E09000007', name: 'Camden' };
const named: DeclaredAreas = { throughoutLondon: false, national: false, boroughs: [hackney, camden] };

const charity = (n: number, extra: Partial<CharityRef> = {}): CharityRef => ({
	id: `c${n}`,
	name: `Charity ${n}`,
	number: String(1000000 + n),
	...extra
});

describe('summariseSchedule', () => {
	it('shows No data when there is no schedule', () => {
		expect(summariseSchedule(null)).toBe(NO_DATA);
		expect(summariseSchedule([])).toBe(NO_DATA);
		expect(summariseSchedule([{ byday: [] }])).toBe(NO_DATA);
	});

	it('orders days and joins them in plain English', () => {
		expect(summariseSchedule([{ byday: ['TH', 'TU'], opens_at: '10:00', closes_at: '12:00' }])).toBe(
			'Tuesdays and Thursdays, 10:00–12:00'
		);
	});

	it('includes the repeat interval and joins several entries', () => {
		expect(
			summariseSchedule([
				{ byday: ['SA'], opens_at: '14:00', closes_at: '16:00', interval: 2 },
				{ byday: ['MO'], opens_at: '18:30' }
			])
		).toBe('Saturdays every 2 weeks, 14:00–16:00; Mondays, from 18:30');
	});

	it('falls back to the free-text description', () => {
		expect(summariseSchedule([{ byday: [], description: 'First Friday of the month' }])).toBe(
			'First Friday of the month'
		);
	});

	it('joins lists', () => {
		expect(listJoin([])).toBe('');
		expect(listJoin(['a'])).toBe('a');
		expect(listJoin(['a', 'b', 'c'])).toBe('a, b and c');
	});
});

describe('declared areas', () => {
	it('covers the named boroughs only, ignoring unknown codes', () => {
		const codes = declaredBoroughCodes({ ...named, boroughs: [...named.boroughs, { code: 'X', name: 'X' }] });
		expect([...codes].sort()).toEqual([camden.code, hackney.code]);
	});

	it('covers every London borough when throughout London or national', () => {
		expect(declaredBoroughCodes({ throughoutLondon: true, national: false, boroughs: [] }).size).toBe(33);
		expect(declaredBoroughCodes({ throughoutLondon: false, national: true, boroughs: [] }).size).toBe(33);
	});

	it('gives numerator and denominator and one table row per borough', () => {
		expect(coverage(named)).toEqual({ declared: 2, total: 33 });
		const rows = areaRows(named);
		expect(rows).toHaveLength(LONDON_BOROUGHS.length);
		expect(rows.filter((r) => r.declared).map((r) => r.name).sort()).toEqual(['Camden', 'Hackney']);
	});
});

describe('buildAreasLayer', () => {
	const layer = buildAreasLayer(named, boundary, { provenance: AREAS_PROVENANCE, illustrative: true });

	it('reuses the borough boundary geometry with an owner-prefixed id', () => {
		expect(layer.kind).toBe('polygon');
		expect(layer.id).toBe(AREAS_LAYER_ID);
		expect(layer.id.startsWith(`${OWNER}:`)).toBe(true);
		expect(layer.url).toBe(boundary.url);
		expect(layer.featureIdProperty).toBe('code');
		expect(layer.level).toBe('borough');
	});

	it('fills only the declared boroughs and labels every borough', () => {
		expect(layer.fillByCode).toEqual({ [hackney.code]: DECLARED_COLOR, [camden.code]: DECLARED_COLOR });
		expect(Object.keys(layer.tooltipByCode ?? {})).toHaveLength(33);
		expect(layer.tooltipByCode?.[hackney.code]).toBe('Declared area of operation');
		expect(layer.tooltipByCode?.['E09000001']).toBe('Not declared');
	});

	it('is marked illustrative and cites both sources', () => {
		expect(layer.illustrative).toBe(true);
		const sources = (Array.isArray(layer.provenance) ? layer.provenance : [layer.provenance]).map(
			(p) => p.evidence_type
		);
		expect(sources).toEqual(['illustrative', 'reference_geography']);
	});
});

describe('illustrative data', () => {
	it('is stable per charity and marked illustrative', async () => {
		const a = await getPlaceProfile(charity(7, { purpose: 'Support for young people' }));
		const b = await getPlaceProfile(charity(7, { purpose: 'Support for young people' }));
		expect(a).toEqual(b);
		for (const part of [a.tags, a.areas, a.services]) {
			expect(part.illustrative).toBe(true);
			expect(part.provenance.evidence_type).toBe('illustrative');
		}
	});

	it('returns valid London boroughs and includes some No data cases', async () => {
		const codes = new Set(LONDON_BOROUGHS.map((b) => b.code));
		const results = await Promise.all(
			Array.from({ length: 200 }, (_, i) => getAreasOfOperation(charity(i, { lat: 51.55, lng: -0.06 })))
		);
		expect(results.some((r) => r.value === null)).toBe(true);
		for (const r of results) {
			for (const b of r.value?.boroughs ?? []) expect(codes.has(b.code)).toBe(true);
		}
	});

	it('keeps registered addresses apart from service locations', async () => {
		const results = await Promise.all(
			Array.from({ length: 100 }, (_, i) => getServices(charity(i, { postcode: 'E8 1AA' })))
		);
		const services = results.flatMap((r) => r.value ?? []);
		expect(services.some((s) => s.location?.kind === 'registered_address')).toBe(true);
		expect(services.some((s) => s.location?.kind === 'service_location')).toBe(true);
		for (const s of services) {
			expect(s.source).toBe('Open Sessions');
			if (s.location?.kind === 'registered_address') expect('lat' in s.location).toBe(false);
		}
	});
});
