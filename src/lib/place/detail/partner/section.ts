import type { DetailSection } from '#lib/place/types.js';

/** Later-phase preview of first-party partnership data. Nothing is saved to the server. */
export const section: DetailSection = {
	id: 'partner',
	label: 'Partnership profile (preview)',
	order: 50,
	load: () => import('./PartnerProfile.svelte')
};
