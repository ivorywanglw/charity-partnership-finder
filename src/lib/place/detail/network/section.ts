import type { DetailSection } from '../../types.js';

/** Network: shared trustees (counts only) and common funders between a charity and its peers. */
export const section: DetailSection = {
	id: 'network',
	label: 'Network',
	order: 30,
	load: () => import('./NetworkSection.svelte')
};
