import { TOOLS } from '#lib/data/stack.js';

export function load() {
	return { tools: TOOLS };
}

export const actions = {
	default: async ({ request }) => {
		const data = await request.formData();
		const selected = data.getAll('tool').map(String);
		const chosen = TOOLS.filter((t) => selected.includes(t.id));
		const selectedSet = new Set(selected);

		const overlaps = chosen
			.flatMap((tool) =>
				tool.overlapWith
					.filter((id) => selectedSet.has(id))
					.map((id) => {
						const other = TOOLS.find((t) => t.id === id)!;
						return {
							a: tool.name,
							b: other.name,
							category: tool.category
						};
					})
			)
			// de-dupe A/B and B/A
			.filter((row, i, all) => {
				const key = [row.a, row.b].sort().join('|');
				return all.findIndex((r) => [r.a, r.b].sort().join('|') === key) === i;
			});

		const discounts = chosen.map((t) => ({
			name: t.name,
			hint: t.discountHint,
			goodFor: t.goodFor,
			watchOut: t.watchOut
		}));

		return { selected, overlaps, discounts };
	}
};
