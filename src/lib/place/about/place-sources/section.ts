/** About view section listing every source behind Place, with licences and status. */
import type { AboutSection } from '#lib/place/types.js';

export const section: AboutSection = {
	id: 'place-sources',
	label: 'Place data sources and licences',
	order: 10,
	load: () => import('./PlaceSources.svelte')
};
