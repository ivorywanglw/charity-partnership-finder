/**
 * Illustrative (fake) data helpers for building the Place frontend before real data lands.
 * Everything built from these must set `illustrative: true` on layers and show the
 * "Illustrative data" badge in panels. Replace call sites with real data functions later.
 */
import { LONDON_BOROUGHS } from './boroughs.js';
import type { PointItem, Provenance } from './types.js';

export const ILLUSTRATIVE: Provenance = {
	source_id: 'illustrative',
	title: 'Illustrative data (not real)',
	publisher: 'Steward Kit demo',
	source_url: '',
	licence: 'n/a',
	attribution: 'Illustrative values for interface development. Not real data.',
	retrieved_at: '2026-12-04',
	as_of: '2026-12-04',
	resolution: 'varies',
	evidence_type: 'illustrative'
};

/** Deterministic number in [0, 1) from a string, so fake values are stable across reloads. */
export function seeded(key: string): number {
	let h = 2166136261;
	for (let i = 0; i < key.length; i++) {
		h ^= key.charCodeAt(i);
		h = Math.imul(h, 16777619);
	}
	return ((h >>> 0) % 100000) / 100000;
}

/** Fake numerator/denominator per borough for an indicator id. Some boroughs return null (missing). */
export function fakeBoroughValues(indicatorId: string) {
	return LONDON_BOROUGHS.map((b) => {
		const r = seeded(indicatorId + b.code);
		if (r < 0.04) return { code: b.code, name: b.name, numerator: null, denominator: null, value: null };
		const denominator = Math.round(80000 + seeded(b.code) * 260000);
		const numerator = Math.round(denominator * (0.03 + r * 0.25));
		return { code: b.code, name: b.name, numerator, denominator, value: numerator / denominator };
	});
}

/** Fake points scattered around a location (within about radiusKm). */
export function fakePointsNear(
	lat: number,
	lng: number,
	count: number,
	categories: string[],
	salt: string,
	radiusKm = 2
): PointItem[] {
	const out: PointItem[] = [];
	for (let i = 0; i < count; i++) {
		const a = seeded(`${salt}a${i}`) * Math.PI * 2;
		const d = Math.sqrt(seeded(`${salt}d${i}`)) * radiusKm;
		const category = categories[Math.floor(seeded(`${salt}c${i}`) * categories.length)];
		out.push({
			id: `${salt}-${i}`,
			lat: lat + (d / 111) * Math.cos(a),
			lng: lng + (d / (111 * Math.cos((lat * Math.PI) / 180))) * Math.sin(a),
			label: `${category.replace(/_/g, ' ')} ${i + 1}`,
			category
		});
	}
	return out;
}

export { LONDON_BOROUGHS };
