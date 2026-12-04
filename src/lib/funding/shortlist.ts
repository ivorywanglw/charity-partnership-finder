import type { ProgrammeMatch } from './matching.ts';
import type { LiveFundingLead } from './live.ts';

export type FundingResult =
	| {
			id: string;
			kind: 'reviewed';
			category: ProgrammeMatch['category'];
			match: ProgrammeMatch;
			source?: LiveFundingLead;
	  }
	| { id: string; kind: 'discovered'; category: 'check'; lead: LiveFundingLead };

function sourceKey(value: string) {
	const url = new URL(value);
	url.hostname = url.hostname.replace(/^www\./, '');
	url.hash = '';
	url.pathname = url.pathname.replace(/\/+$/, '') || '/';
	for (const key of [...url.searchParams.keys()])
		if (/^(utm_|fbclid$|gclid$)/i.test(key)) url.searchParams.delete(key);
	url.searchParams.sort();
	return url.toString();
}

/** Merge exact programme sources, preserving known exclusions and distinct programmes at one funder. */
export function combineFundingResults(
	matches: ProgrammeMatch[],
	leads: LiveFundingLead[]
): FundingResult[] {
	const bySource = new Map<string, LiveFundingLead>();
	for (const lead of leads) {
		const key = sourceKey(lead.url);
		if (!bySource.has(key)) bySource.set(key, lead);
	}
	const reviewed: FundingResult[] = matches.map((match) => ({
		id: `programme:${match.programme.id}`,
		kind: 'reviewed',
		category: match.category,
		match,
		source: bySource.get(sourceKey(match.programme.sourceUrl))
	}));
	for (const match of matches) bySource.delete(sourceKey(match.programme.sourceUrl));
	const discoveries: FundingResult[] = [...bySource.values()].map((lead) => ({
		id: `source:${sourceKey(lead.url)}`,
		kind: 'discovered',
		category: 'check',
		lead
	}));
	const checked = reviewed.filter((item) => item.category === 'check');
	const results = reviewed.filter((item) => item.category === 'shortlist');
	// Preserve reviewed relevance ordering while bringing new sources into the same visible shortlist.
	for (let i = 0; i < Math.max(checked.length / 2, discoveries.length); i++) {
		results.push(...checked.slice(i * 2, i * 2 + 2));
		if (discoveries[i]) results.push(discoveries[i]);
	}
	return [...results, ...reviewed.filter((item) => item.category === 'not-fit')];
}
