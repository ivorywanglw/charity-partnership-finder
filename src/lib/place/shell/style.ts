/** Pure styling and clustering helpers for drawing Place layers on the Leaflet map. */
import type { LineItem } from '../types.js';

/** Calm, colour-blind-friendlier categorical palette used when a layer gives no colours. */
export const CATEGORY_PALETTE = [
	'#0f766e',
	'#b45309',
	'#6d28d9',
	'#0369a1',
	'#be123c',
	'#4d7c0f',
	'#a16207',
	'#475569'
] as const;

/** Colour per category: the layer's own colours first, then the palette in first-seen order. */
export function categoryColors(categories: string[], given: Record<string, string> = {}): Record<string, string> {
	const out: Record<string, string> = {};
	let next = 0;
	for (const category of categories) {
		if (category in out) continue;
		out[category] = given[category] ?? CATEGORY_PALETTE[next++ % CATEGORY_PALETTE.length];
	}
	return out;
}

/** Line thickness in pixels for a relationship weight (e.g. shared-trustee count). */
export function lineWidth(weight: number): number {
	const w = Number.isFinite(weight) && weight > 0 ? weight : 0;
	return Math.round((1.5 + Math.min(7, Math.sqrt(w) * 1.6)) * 10) / 10;
}

/** Inferred lines are dashed, calculated dotted, documented solid. */
export function lineDash(status: LineItem['status']): string | undefined {
	if (status === 'inferred') return '7 6';
	if (status === 'calculated') return '1 6';
	return undefined;
}

export const LINE_STATUS_LABEL: Record<LineItem['status'], string> = {
	documented: 'Documented',
	calculated: 'Calculated',
	inferred: 'Inferred'
};

export type GridCluster<T> = { items: T[]; lat: number; lng: number };

/**
 * Simple screen-grid clustering: items whose projected pixel position falls in the same
 * `cellPx` square become one cluster, placed at the members' mean position. Order is stable.
 */
export function gridCluster<T extends { lat: number; lng: number }>(
	items: T[],
	project: (lat: number, lng: number) => { x: number; y: number },
	cellPx = 56
): GridCluster<T>[] {
	const cells = new Map<string, T[]>();
	for (const item of items) {
		if (!Number.isFinite(item.lat) || !Number.isFinite(item.lng)) continue;
		const p = project(item.lat, item.lng);
		const key = `${Math.floor(p.x / cellPx)}:${Math.floor(p.y / cellPx)}`;
		const bucket = cells.get(key);
		if (bucket) bucket.push(item);
		else cells.set(key, [item]);
	}
	return [...cells.values()].map((members) => ({
		items: members,
		lat: members.reduce((s, m) => s + m.lat, 0) / members.length,
		lng: members.reduce((s, m) => s + m.lng, 0) / members.length
	}));
}

/** Diameter in pixels for a cluster bubble of `n` items. */
export function clusterSize(n: number): number {
	return Math.round(Math.min(48, 24 + Math.log2(Math.max(2, n)) * 4));
}
