import type { PlaceTool } from '../../types.js';

export const tool: PlaceTool = {
	id: 'explain',
	label: 'Explain this area',
	order: 20,
	load: () => import('./Explain.svelte')
};
