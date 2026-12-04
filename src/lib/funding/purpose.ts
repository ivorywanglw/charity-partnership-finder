import type { Opportunity } from './opportunities.ts';
import { focuses } from './programme-conditions.ts';

// Small, explicit English vocabulary for the baseline. This is word overlap, not eligibility.
const synonyms: Record<string, string> = Object.create(null);
for (const [term, alternatives] of Object.entries({
	sport: 'sports football boxing basketball rugby cricket swimming exercise fitness',
	youth: 'young teenager teenagers teen teens adolescent adolescents',
	children: 'child kids kid',
	environment: 'environmental climate conservation biodiversity wildlife nature',
	disability: 'disabilities disabled',
	refugee: 'refugees asylum',
	migrant: 'migrants migration',
	housing: 'homeless homelessness',
	heritage: 'historic historical history',
	arts: 'art artistic creative creativity',
	community: 'communities',
	education: 'educational learning learners',
	poverty: 'poor deprivation',
	wellbeing: 'wellness'
})) {
	synonyms[term] = term;
	for (const word of alternatives.split(' ')) synonyms[word] = term;
}
const ignored = new Set(
	'a an and are as at be been being but by can charity charities do does for from fund funding funds grant grants have help helping in into is it its local may more not of on or our people project projects provide providing request support supporting that the their them these they this those through to up us want we will with work working would you your'.split(
		' '
	)
);
function terms(text: string) {
	return new Set(
		(
			text
				.toLowerCase()
				.normalize('NFKC')
				.match(/\p{L}+/gu) ?? []
		)
			.filter((word) => word.length > 2 && !ignored.has(word))
			.map((word) => synonyms[word] ?? word)
	);
}

export function purposeOverlap(description: string, programme: Opportunity) {
	const query = terms(description);
	// Avoid rewarding terms mentioned only in an exclusion or application instruction.
	const positiveClauses = programme.eligibility
		.split(/[.;]/)
		.filter(
			(clause) =>
				!/\b(not|no|excluded?|exclusions?|cannot|can't|only|must|require[sd]?)\b/i.test(clause)
		);
	const source = terms(
		[
			programme.title,
			...positiveClauses,
			...(programme.conditions?.focus ?? []).map((focus) => focuses[focus])
		].join(' ')
	);
	const shared = [...query].filter((term) => source.has(term)).sort();
	return { terms: shared, score: shared.length };
}
