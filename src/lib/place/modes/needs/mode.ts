import type { PlaceMode } from '#lib/place/types.js';

export const mode: PlaceMode = {
	id: 'needs',
	label: 'Needs vs provision',
	description: 'Shade areas by a local indicator and set it beside the services listed for an activity.',
	order: 20,
	load: () => import('./NeedsMode.svelte')
};
