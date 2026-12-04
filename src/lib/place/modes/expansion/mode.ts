import type { PlaceMode } from '#lib/place/types.js';

export const mode: PlaceMode = {
	id: 'expansion',
	label: 'Expansion candidates',
	description:
		'Need against relevant provision by borough, as a bivariate map and a scatter plot, with boroughs worth investigating further.',
	order: 30,
	load: () => import('./ExpansionMode.svelte')
};
