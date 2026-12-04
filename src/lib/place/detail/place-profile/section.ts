/** Detail section: what a charity does, where it says it works and the services it lists. */
import type { DetailSection } from '../../types.js';

export const section: DetailSection = {
	id: 'place-profile',
	label: 'Where they work',
	order: 10,
	load: () => import('./PlaceProfile.svelte')
};
