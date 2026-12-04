/** Shared GeoJSON loader: one request per URL for the map and the table view. */
import type { FeatureCollection } from 'geojson';

const cache = new Map<string, Promise<FeatureCollection>>();

export function loadGeoJson(url: string): Promise<FeatureCollection> {
	let pending = cache.get(url);
	if (!pending) {
		pending = fetch(url).then(async (res) => {
			if (!res.ok) throw new Error(`Could not load map layer (${res.status})`);
			return (await res.json()) as FeatureCollection;
		});
		// A failed load can be retried later.
		pending.catch(() => cache.delete(url));
		cache.set(url, pending);
	}
	return pending;
}
