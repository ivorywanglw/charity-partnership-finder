import type { PlaceMode } from '#lib/place/types.js';

export const mode: PlaceMode = {
	id: 'needs',
	label: 'Needs vs provision',
	description:
		'Shade London by a need indicator at the level its source publishes, and set it beside local charities for an activity.',
	order: 20,
	load: () => import('./NeedsMode.svelte')
};
