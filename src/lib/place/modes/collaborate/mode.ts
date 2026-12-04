/**
 * Collaborate: other London charities worth investigating further, grouped by reason.
 * A Place panel mode for now; it becomes a workspace tab (beside Compare and Trustees) later.
 * Design: docs/specs/collaboration-suggestions.md.
 */
import type { PlaceMode } from '#lib/place/types.js';

export const mode: PlaceMode = {
	id: 'collaborate',
	label: 'Collaborate',
	description:
		'Other London charities worth investigating further, grouped by why they could fit, with the evidence for each.',
	order: 40,
	load: () => import('./CollaboratePanel.svelte')
};
