/** The always-on London borough boundary layer the shell publishes while Place is on. */
import type { LayerManifestEntry } from '../manifest.js';
import { polygonLayerFromManifest } from '../manifest.js';
import { publishedLayers } from '../registry.js';
import type { PolygonLayer } from '../types.js';

export const SHELL_OWNER = 'shell';
export const BOROUGH_MANIFEST_ID = 'london-boroughs-2021';

/** Borough boundaries from the published manifest: selectable, level borough. Null if not published. */
export function boroughBoundaryLayer(entries: LayerManifestEntry[] = publishedLayers): PolygonLayer | null {
	const entry = entries.find((e) => e.id === BOROUGH_MANIFEST_ID && e.kind === 'polygon');
	if (!entry) return null;
	return polygonLayerFromManifest(entry, {
		id: `${SHELL_OWNER}:${entry.id}`,
		selectable: true,
		level: 'borough'
	});
}
