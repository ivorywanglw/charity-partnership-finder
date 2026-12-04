/** Loads a published boundary GeoJSON once per URL (used to outline the selected borough). */
import type { FeatureCollection } from 'geojson';

const cache = new Map<string, Promise<FeatureCollection>>();

export function loadBoundaries(url: string): Promise<FeatureCollection> {
	let pending = cache.get(url);
	if (!pending) {
		pending = fetch(url).then((res) => {
			if (!res.ok) throw new Error(`Could not load boundaries (${res.status})`);
			return res.json() as Promise<FeatureCollection>;
		});
		pending.catch(() => cache.delete(url));
		cache.set(url, pending);
	}
	return pending;
}
