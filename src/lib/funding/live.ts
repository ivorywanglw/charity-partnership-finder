import { countries, type Country } from './programme-conditions.ts';

export interface LiveFundingInput {
	purpose: string;
	country: Country;
	area: string;
	amount: number;
}
export interface LiveFundingLead {
	title: string;
	url: string;
	host: string;
	sourceKind: 'known-funder' | 'government' | 'discovered';
	excerpt: string;
	pageReadAt: string | null;
	evidence: { label: string; text: string }[];
}
export interface LiveFundingResponse {
	input: LiveFundingInput;
	query: string;
	searchedAt: string;
	expiresAt: string;
	cache: 'fresh' | 'cached' | 'stale';
	notice: string | null;
	results: LiveFundingLead[];
}
export function parseLiveInput(raw: unknown): LiveFundingInput {
	if (!raw || typeof raw !== 'object')
		throw new Error('Provide a project purpose, location and amount.');
	const data = raw as Record<string, unknown>;
	if (
		typeof data.purpose !== 'string' ||
		data.purpose.trim().length < 3 ||
		data.purpose.length > 2000
	)
		throw new Error('Describe your purpose in 3–2,000 characters.');
	if (!countries.includes(data.country as Country)) throw new Error('Choose a project country.');
	if (typeof data.area !== 'string' || data.area.length > 120)
		throw new Error('Keep the town or region under 120 characters.');
	if (
		typeof data.amount !== 'number' ||
		!Number.isFinite(data.amount) ||
		data.amount < 0.01 ||
		data.amount > 100_000_000
	)
		throw new Error('Enter a grant request between £0.01 and £100 million.');
	const clean = (s: string) =>
		s
			.replace(/[\u0000-\u001f\u007f]/g, ' ')
			.replace(/\s+/g, ' ')
			.trim();
	if (clean(data.purpose).length < 3)
		throw new Error('Describe your purpose in 3–2,000 characters.');
	return {
		purpose: clean(data.purpose),
		country: data.country as Country,
		area: clean(data.area),
		amount: data.amount
	};
}
