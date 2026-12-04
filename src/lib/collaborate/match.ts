// Rule-based partnership matching for the Collaborate tab (demo).
// Every criterion is 0, 0.5 or 1, weights are fixed, and the result is a heuristic,
// not a prediction. See docs/specs/collaboration-suggestions.md ("Demo mechanism").

export type Level = 0 | 0.5 | 1;
export type CriterionKey = 'mission' | 'beneficiaries' | 'geography' | 'complementarity' | 'need';

export interface Criterion {
	key: CriterionKey;
	label: string;
	weight: number;
	value: Level;
	reason: string;
}

export const CRITERIA: { key: CriterionKey; label: string; weight: number }[] = [
	{ key: 'mission', label: 'Mission alignment', weight: 0.2 },
	{ key: 'beneficiaries', label: 'Beneficiary overlap', weight: 0.2 },
	{ key: 'geography', label: 'Geographic alignment', weight: 0.2 },
	{ key: 'complementarity', label: 'Service complementarity', weight: 0.3 },
	{ key: 'need', label: 'Community needs alignment', weight: 0.1 }
];

// Services are detected from purpose text and tags with plain keyword rules.
export const SERVICES: Record<string, { label: string; words: string[] }> = {
	mental_health: { label: 'Mental health', words: ['mental health', 'wellbeing', 'counselling', 'emotional', 'anxiety', 'depression'] },
	employment: { label: 'Employment support', words: ['employment', 'employability', 'jobs', 'job ', 'careers', 'skills training', 'into work'] },
	housing: { label: 'Housing support', words: ['housing', 'homeless', 'tenancy', 'accommodation', 'rough sleep'] },
	debt: { label: 'Debt advice', words: ['debt', 'money advice', 'welfare rights'] },
	food: { label: 'Food provision', words: ['food', 'meals', 'hunger', 'food bank', 'pantry'] },
	financial: { label: 'Financial advice', words: ['financial', 'benefits advice', 'budgeting', 'money management', 'poverty'] },
	elderly: { label: 'Elderly care', words: ['older people', 'elderly', 'later life', 'dementia', 'pensioner'] },
	transport: { label: 'Community transport', words: ['transport', 'dial-a-ride', 'travel'] },
	disability: { label: 'Disability support', words: ['disab', 'special needs', 'sen ', 'learning difficult'] },
	sport: { label: 'Sports activities', words: ['sport', 'football', 'physical activity', 'exercise', 'fitness'] },
	digital: { label: 'Digital inclusion', words: ['digital', 'computer', 'online skills', 'it skills'] },
	library: { label: 'Libraries', words: ['library', 'libraries', 'reading'] },
	refugee: { label: 'Refugee support', words: ['refugee', 'asylum', 'migrant'] },
	language: { label: 'Language education', words: ['english language', 'esol', 'language', 'literacy'] },
	youth: { label: 'Youth services', words: ['young people', 'youth', 'teenager', 'adolescent'] },
	community_centre: { label: 'Community centres', words: ['community centre', 'community hall', 'community space'] },
	childcare: { label: 'Childcare', words: ['childcare', 'nursery', 'pre-school', 'preschool', 'creche'] }
};

// Hard-coded for the demo; becomes the reviewed complementary-activities table later.
export const COMPLEMENTS: { a: string; b: string; collaboration: string }[] = [
	{ a: 'mental_health', b: 'employment', collaboration: 'Wellbeing & employability' },
	{ a: 'housing', b: 'debt', collaboration: 'Housing stability' },
	{ a: 'food', b: 'financial', collaboration: 'Poverty reduction' },
	{ a: 'food', b: 'debt', collaboration: 'Poverty reduction' },
	{ a: 'elderly', b: 'transport', collaboration: 'Accessible care' },
	{ a: 'disability', b: 'sport', collaboration: 'Inclusive recreation' },
	{ a: 'digital', b: 'library', collaboration: 'Digital skills workshops' },
	{ a: 'refugee', b: 'language', collaboration: 'Community integration' },
	{ a: 'youth', b: 'community_centre', collaboration: 'Shared programme delivery' },
	{ a: 'employment', b: 'childcare', collaboration: 'Employment accessibility' },
	{ a: 'youth', b: 'mental_health', collaboration: 'Youth wellbeing' },
	{ a: 'housing', b: 'mental_health', collaboration: 'Sustained tenancies' }
];

export const BENEFICIARIES: Record<string, string[]> = {
	'Young people': ['young people', 'youth', 'teenager', 'adolescent', 'students'],
	Children: ['children', 'child', 'families', 'pupils'],
	'Older people': ['older people', 'elderly', 'later life', 'pensioner'],
	'Disabled people': ['disab', 'special needs', 'learning difficult'],
	'Refugees & migrants': ['refugee', 'asylum', 'migrant'],
	'People on low incomes': ['poverty', 'low income', 'disadvantaged', 'deprived', 'hardship', 'hunger'],
	'People without homes': ['homeless', 'rough sleep'],
	Women: ['women', 'girls', 'mothers'],
	Carers: ['carer', 'caring for']
};

function find<T extends string>(text: string, dict: Record<T, string[]>): T[] {
	const t = ` ${text.toLowerCase()} `;
	return (Object.keys(dict) as T[]).filter((k) => dict[k].some((w) => t.includes(w)));
}

export function detectServices(text: string): string[] {
	const words = Object.fromEntries(Object.entries(SERVICES).map(([k, v]) => [k, v.words]));
	return find(text, words);
}

export function detectBeneficiaries(text: string): string[] {
	return find(text, BENEFICIARIES);
}

export interface Complement {
	mine: string;
	theirs: string;
	collaboration: string;
}

export function complementsBetween(mine: string[], theirs: string[]): Complement[] {
	const out: Complement[] = [];
	for (const c of COMPLEMENTS) {
		if (mine.includes(c.a) && theirs.includes(c.b) && !theirs.includes(c.a))
			out.push({ mine: c.a, theirs: c.b, collaboration: c.collaboration });
		else if (mine.includes(c.b) && theirs.includes(c.a) && !theirs.includes(c.b))
			out.push({ mine: c.b, theirs: c.a, collaboration: c.collaboration });
	}
	return out;
}

export interface Org {
	text: string; // purpose / description plus tags
	sameAreaAs?: boolean; // same borough or district as the user's charity
	distanceMiles?: number | null;
	purposeFitPct?: number | null; // existing peer purpose fit, 0–100
}

const label = (v: Level) => (v === 1 ? 'Strong' : v === 0.5 ? 'Partial' : 'None');

export function assess(you: Org, peer: Org): Criterion[] {
	const yourServices = detectServices(you.text);
	const theirServices = detectServices(peer.text);
	const sharedBen = detectBeneficiaries(you.text).filter((b) =>
		detectBeneficiaries(peer.text).includes(b)
	);
	const comps = complementsBetween(yourServices, theirServices);

	const fit = peer.purposeFitPct ?? 0;
	const mission: Level = fit >= 60 ? 1 : fit >= 30 ? 0.5 : 0;
	const beneficiaries: Level = sharedBen.length >= 2 ? 1 : sharedBen.length === 1 ? 0.5 : 0;
	const d = peer.distanceMiles;
	const geography: Level = peer.sameAreaAs || (d != null && d <= 2) ? 1 : d != null && d <= 5 ? 0.5 : 0;
	const complementarity: Level = comps.length ? 1 : 0;
	// No need data in the workspace yet: partial by default until Place needs are wired in.
	const need: Level = 0.5;

	const reasons: Record<CriterionKey, string> = {
		mission: `Purpose fit ${fit}%`,
		beneficiaries: sharedBen.length ? `Both serve: ${sharedBen.join(', ')}` : 'No shared beneficiary group found in their descriptions',
		geography: d != null ? `${d} mi apart` : peer.sameAreaAs ? 'Same area' : 'Distance unknown',
		complementarity: comps.length
			? comps.map((c) => `${SERVICES[c.mine].label} + ${SERVICES[c.theirs].label} → ${c.collaboration}`).join('; ')
			: 'No complementary service pair in the matrix',
		need: 'Illustrative until Place needs data is connected'
	};
	const values: Record<CriterionKey, Level> = { mission, beneficiaries, geography, complementarity, need };
	return CRITERIA.map((c) => ({ ...c, value: values[c.key], reason: `${label(values[c.key])} · ${reasons[c.key]}` }));
}

export function score(criteria: { weight: number; value: Level }[]): number {
	return Math.round(criteria.reduce((s, c) => s + c.weight * c.value, 0) * 1000) / 10;
}

export const LEVELS: { value: Level; label: string }[] = [
	{ value: 0, label: 'None' },
	{ value: 0.5, label: 'Partial' },
	{ value: 1, label: 'Strong' }
];
