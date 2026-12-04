import type { PlaceMode } from '#lib/place/types.js';

export const mode: PlaceMode = {
	id: 'around',
	label: 'Around me',
	description: 'Charities, community assets and services near a location.',
	order: 10,
	load: () => import('./AroundMode.svelte')
};
