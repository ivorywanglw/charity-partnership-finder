export type TrusteePerson = {
	name: string;
	chair: boolean;
	appointment: string | null;
};

export type CharityBoard = {
	id: string;
	name: string;
	number: string;
	href: string;
	trustees: TrusteePerson[];
};

export type TrusteeNode = {
	id: string;
	name: string;
	chairSomewhere: boolean;
	charities: { id: string; name: string; number: string; href: string; chair: boolean }[];
};

export type TrusteeGraph = {
	trustees: TrusteeNode[];
	boards: CharityBoard[];
	sharedCount: number;
};

export function normalizeTrusteeName(name: string) {
	return name
		.toLowerCase()
		.replace(/\b(qfsm|mbe|obe|cbe|jp|dl|qc|kc|dr|prof|sir|dame|rev|the)\b/gi, '')
		.replace(/[^a-z0-9\s]/g, ' ')
		.replace(/\s+/g, ' ')
		.trim();
}

export function trusteeIdFromName(name: string) {
	const key = normalizeTrusteeName(name) || name.toLowerCase().trim();
	return key.replace(/\s+/g, '-');
}

export function parseTrustees(
	raw: { name?: string; chair?: boolean; appointment?: string | null }[] | null | undefined
): TrusteePerson[] {
	if (!raw?.length) return [];
	return raw
		.map((t) => ({
			name: String(t.name ?? '').trim(),
			chair: Boolean(t.chair),
			appointment: t.appointment ?? null
		}))
		.filter((t) => t.name);
}

export function buildTrusteeGraph(
	boards: CharityBoard[],
	opts?: { keepBoardIds?: string[] }
): TrusteeGraph {
	const byId = new Map<string, TrusteeNode>();
	const keepBoardIds = new Set(opts?.keepBoardIds ?? []);

	for (const board of boards) {
		for (const person of board.trustees) {
			const id = trusteeIdFromName(person.name);
			const existing = byId.get(id);
			const link = {
				id: board.id,
				name: board.name,
				number: board.number,
				href: board.href,
				chair: person.chair
			};
			if (!existing) {
				byId.set(id, {
					id,
					name: person.name,
					chairSomewhere: person.chair,
					charities: [link]
				});
			} else {
				if (!existing.charities.some((c) => c.id === board.id)) {
					existing.charities.push(link);
				}
				existing.chairSomewhere = existing.chairSomewhere || person.chair;
				if (person.name.length > existing.name.length) existing.name = person.name;
			}
		}
	}

	const trustees = [...byId.values()].sort(
		(a, b) => b.charities.length - a.charities.length || a.name.localeCompare(b.name)
	);
	const sharedCount = trustees.filter((t) => t.charities.length > 1).length;

	return {
		trustees,
		boards: boards.filter((b) => b.trustees.length > 0 || keepBoardIds.has(b.id)),
		sharedCount
	};
}

export function sharedTrusteesBetween(graph: TrusteeGraph, charityIds: string[]) {
	if (charityIds.length < 2) return [];
	const set = new Set(charityIds);
	return graph.trustees.filter((t) => t.charities.filter((c) => set.has(c.id)).length >= 2);
}
