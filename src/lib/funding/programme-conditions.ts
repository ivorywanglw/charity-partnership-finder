export const focuses = {
	sport: 'Sport & physical activity',
	community: 'Community & wellbeing',
	youth: 'Children & young people',
	environment: 'Nature & environment',
	heritage: 'Heritage & culture',
	justice: 'Rights & social justice',
	other: 'Other / mixed'
} as const;
export const expenses = {
	activities: 'Delivering activities',
	core: 'Salaries & running costs',
	capital: 'Buildings & renovation',
	equipment: 'Equipment'
} as const;
export const countries = ['England', 'Scotland', 'Wales', 'Northern Ireland', 'Ireland'] as const;
export type Focus = keyof typeof focuses;
export type Expense = keyof typeof expenses;
export type Country = (typeof countries)[number];

export interface ProgrammeConditions {
	amount?: {
		min?: number;
		max?: number;
		maxExclusive?: boolean;
		basis: 'total' | 'annual' | 'typical';
	};
	countries?: Country[];
	allowedExpenses?: Expense[];
	excludedExpenses?: Expense[];
	focus?: Focus[];
	leadDays?: number;
	leadKind?: 'minimum' | 'decision';
	incomeMin?: number;
	incomeMax?: number;
	incomeMaxExclusive?: boolean;
	smallGrant?: { requestMax: number; incomeMaxExclusive: number };
	toConfirm: string;
}

export function validateConditions(value: ProgrammeConditions) {
	if (
		!value ||
		typeof value !== 'object' ||
		typeof value.toConfirm !== 'string' ||
		!value.toConfirm.trim()
	)
		throw new Error('Programme conditions need a remaining-eligibility note.');
	const nonnegative = (n: unknown) => typeof n === 'number' && Number.isFinite(n) && n >= 0;
	for (const key of ['leadDays', 'incomeMin', 'incomeMax'] as const)
		if (value[key] !== undefined && !nonnegative(value[key])) throw new Error(`Invalid ${key}.`);
	if (
		value.leadDays !== undefined &&
		(!Number.isInteger(value.leadDays) || !['minimum', 'decision'].includes(value.leadKind ?? ''))
	)
		throw new Error('Lead time needs a whole day count and a minimum/decision basis.');
	if (value.incomeMaxExclusive !== undefined && typeof value.incomeMaxExclusive !== 'boolean')
		throw new Error('Invalid income boundary.');
	if (value.amount) {
		if (!['total', 'annual', 'typical'].includes(value.amount.basis))
			throw new Error('Invalid amount basis.');
		if (value.amount.maxExclusive !== undefined && typeof value.amount.maxExclusive !== 'boolean')
			throw new Error('Invalid amount boundary.');
		for (const n of [value.amount.min, value.amount.max])
			if (n !== undefined && !nonnegative(n)) throw new Error('Invalid grant amount.');
		if (
			value.amount.min !== undefined &&
			value.amount.max !== undefined &&
			value.amount.min > value.amount.max
		)
			throw new Error('Reversed grant range.');
	}
	for (const [items, allowed] of [
		[value.countries, countries],
		[value.allowedExpenses, Object.keys(expenses)],
		[value.excludedExpenses, Object.keys(expenses)],
		[value.focus, Object.keys(focuses)]
	] as const)
		if (
			items !== undefined &&
			(!Array.isArray(items) || !items.length || items.some((x) => !allowed.includes(x as never)))
		)
			throw new Error('Invalid condition choices.');
	if (
		value.smallGrant &&
		(!nonnegative(value.smallGrant.requestMax) || !nonnegative(value.smallGrant.incomeMaxExclusive))
	)
		throw new Error('Invalid small-grant income limit.');
}
