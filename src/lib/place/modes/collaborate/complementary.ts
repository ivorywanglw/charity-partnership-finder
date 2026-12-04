/**
 * Complementary activities table: human-authored pairs of UK-CAT-style activity tags that
 * commonly work together, each with a one-line rationale and an owner. It drives the
 * "Same area, different work" reason and is shown in the Collaborate panel.
 *
 * Governance: same as the need ↔ activity mapping. Owner and review process are still open
 * (see docs/specs/collaboration-suggestions.md, open questions), so every row says 'TBC'.
 * Tags are UK-CAT-style names; map them to UK-CAT codes when the table is reviewed.
 */

export const ACTIVITY_TAGS = [
	'food_poverty',
	'debt_advice',
	'homelessness',
	'mental_health',
	'older_people',
	'transport',
	'children_youth',
	'family_support',
	'employment',
	'skills',
	'refugees',
	'legal_advice',
	'energy_advice'
] as const;

export type ActivityTag = (typeof ACTIVITY_TAGS)[number];

export const ACTIVITY_LABELS: Record<ActivityTag, string> = {
	food_poverty: 'Food poverty',
	debt_advice: 'Debt advice',
	homelessness: 'Homelessness',
	mental_health: 'Mental health',
	older_people: 'Older people',
	transport: 'Community transport',
	children_youth: 'Children and youth',
	family_support: 'Family support',
	employment: 'Employment support',
	skills: 'Skills and training',
	refugees: 'Refugees and asylum seekers',
	legal_advice: 'Legal advice',
	energy_advice: 'Energy advice'
};

export type ComplementaryPair = {
	a: ActivityTag;
	b: ActivityTag;
	rationale: string;
	owner: 'TBC';
};

export const COMPLEMENTARY_ACTIVITIES: ComplementaryPair[] = [
	{
		a: 'food_poverty',
		b: 'debt_advice',
		rationale: 'People using food support often have problem debt; advice can tackle the cause.',
		owner: 'TBC'
	},
	{
		a: 'homelessness',
		b: 'mental_health',
		rationale: 'Mental ill health is both a common cause and a common effect of losing a home.',
		owner: 'TBC'
	},
	{
		a: 'older_people',
		b: 'transport',
		rationale: 'Community transport lets older people reach the groups and services that exist.',
		owner: 'TBC'
	},
	{
		a: 'children_youth',
		b: 'family_support',
		rationale: 'Work with young people goes further when parents and carers are supported too.',
		owner: 'TBC'
	},
	{
		a: 'employment',
		b: 'skills',
		rationale: 'Job support works best alongside training in the skills employers ask for.',
		owner: 'TBC'
	},
	{
		a: 'refugees',
		b: 'legal_advice',
		rationale: 'Immigration status shapes what other support people can get, so legal advice comes early.',
		owner: 'TBC'
	},
	{
		a: 'energy_advice',
		b: 'debt_advice',
		rationale: 'Energy arrears are a common debt; advice on bills and on debt work best together.',
		owner: 'TBC'
	}
];

/** The table row pairing two tags, in either direction, if there is one. */
export function complementaryPair(x: ActivityTag, y: ActivityTag): ComplementaryPair | undefined {
	return COMPLEMENTARY_ACTIVITIES.find((p) => (p.a === x && p.b === y) || (p.a === y && p.b === x));
}
