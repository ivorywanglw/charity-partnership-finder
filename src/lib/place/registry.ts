/**
 * Auto-discovered Place extension points. Add a folder with the right file and it appears;
 * no shared list to edit:
 *   modes/<id>/mode.ts        export const mode: PlaceMode
 *   detail/<id>/section.ts    export const section: DetailSection
 *   about/<id>/section.ts     export const section: AboutSection
 *   tools/<id>/tool.ts        export const tool: PlaceTool
 *   published/layers/*.json   pipeline layer manifest entries
 */
import type { AboutSection, DetailSection, PlaceMode, PlaceTool } from './types.js';
import type { LayerManifestEntry } from './manifest.js';

const byOrder = <T extends { order: number }>(a: T, b: T) => a.order - b.order;

export const modes: PlaceMode[] = Object.values(
	import.meta.glob<{ mode: PlaceMode }>('./modes/*/mode.ts', { eager: true })
)
	.map((m) => m.mode)
	.sort(byOrder);

export const detailSections: DetailSection[] = Object.values(
	import.meta.glob<{ section: DetailSection }>('./detail/*/section.ts', { eager: true })
)
	.map((m) => m.section)
	.sort(byOrder);

export const aboutSections: AboutSection[] = Object.values(
	import.meta.glob<{ section: AboutSection }>('./about/*/section.ts', { eager: true })
)
	.map((m) => m.section)
	.sort(byOrder);

export const tools: PlaceTool[] = Object.values(
	import.meta.glob<{ tool: PlaceTool }>('./tools/*/tool.ts', { eager: true })
)
	.map((m) => m.tool)
	.sort(byOrder);

export const publishedLayers: LayerManifestEntry[] = Object.values(
	import.meta.glob<LayerManifestEntry>('./published/layers/*.json', { eager: true, import: 'default' })
).sort((a, b) => a.order - b.order);
