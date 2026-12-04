import type { PlaceTool } from '../../types.js';

export const tool: PlaceTool = {
	id: 'ask',
	label: 'Ask',
	order: 10,
	load: () => import('./Ask.svelte')
};
