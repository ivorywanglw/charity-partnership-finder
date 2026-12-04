import { describe, expect, it } from 'vitest';
import { LONDON_BOROUGHS } from '#lib/place/boroughs.js';
import type { CharityRef } from '#lib/place/types.js';
import {
	getDeclaredOperatingAreas,
	getInferredRelationships,
	requestMagicLink,
	verifyMagicLink
} from './data.js';

const charity = (id: string, extra: Partial<CharityRef> = {}): CharityRef => ({
	id,
	name: `Charity ${id}`,
	number: id,
	...extra
});
const codes = new Set(LONDON_BOROUGHS.map((b) => b.code));

describe('illustrative declared areas', () => {
	it('is stable, marked illustrative and uses real borough codes', async () => {
		for (let i = 0; i < 40; i++) {
			const a = await getDeclaredOperatingAreas(charity(`c${i}`));
			const b = await getDeclaredOperatingAreas(charity(`c${i}`));
			expect(a).toEqual(b);
			expect(a.illustrative).toBe(true);
			expect(a.provenance.evidence_type).toBe('illustrative');
			if (a.codes) {
				expect(a.codes.length).toBeGreaterThan(0);
				expect(a.codes.every((c) => codes.has(c))).toBe(true);
			}
		}
	});

	it('returns null (no data) for some charities, never an empty list', async () => {
		const all = await Promise.all(
			Array.from({ length: 60 }, (_, i) => getDeclaredOperatingAreas(charity(`n${i}`)))
		);
		expect(all.some((a) => a.codes === null)).toBe(true);
		expect(all.some((a) => a.codes !== null && a.codes.length === 0)).toBe(false);
	});

	it('includes the borough nearest a known location', async () => {
		const hackney = LONDON_BOROUGHS.find((b) => b.name === 'Hackney')!;
		for (let i = 0; i < 20; i++) {
			const a = await getDeclaredOperatingAreas(
				charity(`h${i}`, { lat: hackney.lat, lng: hackney.lng })
			);
			if (a.codes) expect(a.codes).toContain(hackney.code);
		}
	});
});

describe('illustrative inferred relationships', () => {
	it('uses placeholder organisations, counts only and illustrative provenance', async () => {
		const edges = await getInferredRelationships(charity('ew-1'));
		expect(edges.length).toBeGreaterThanOrEqual(3);
		expect(new Set(edges.map((e) => e.id)).size).toBe(edges.length);
		for (const e of edges) {
			expect(e.illustrative).toBe(true);
			expect(e.provenance.evidence_type).toBe('illustrative');
			expect(e.target.name).toMatch(/^Example charity [A-Z]$/);
			expect(['calculated', 'inferred']).toContain(e.status);
			expect(e.count === null || (Number.isInteger(e.count) && e.count > 0)).toBe(true);
			expect(Object.keys(e).sort()).toEqual(
				[
					'count',
					'evidence',
					'id',
					'illustrative',
					'provenance',
					'source_id',
					'status',
					'target',
					'type'
				].sort()
			);
		}
		expect(await getInferredRelationships(charity('ew-1'))).toEqual(edges);
	});
});

describe('magic link (preview)', () => {
	it('never sends and expires after 15 minutes', async () => {
		const now = new Date('2026-12-04T10:00:00Z');
		const req = await requestMagicLink('ew-1', '  admin@charity.org ', now);
		expect(req).toEqual({
			charity_id: 'ew-1',
			email: 'admin@charity.org',
			delivery: 'preview_not_sent',
			requested_at: '2026-12-04T10:00:00.000Z',
			expires_at: '2026-12-04T10:15:00.000Z'
		});
		const session = await verifyMagicLink(req, now);
		expect(session.email).toBe('admin@charity.org');
	});

	it('rejects an invalid address', async () => {
		await expect(requestMagicLink('ew-1', 'not-an-email')).rejects.toThrow(/email address/);
	});
});
