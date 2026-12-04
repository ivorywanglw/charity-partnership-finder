import assert from 'node:assert/strict';
import test from 'node:test';
import catalogue from '../src/lib/data/opportunities.json' with { type: 'json' };
import { validateOpportunities } from '../src/lib/funding/opportunities.ts';
import { matchProgrammes, type FundingProject } from '../src/lib/funding/matching.ts';
import { combineFundingResults } from '../src/lib/funding/shortlist.ts';
import type { LiveFundingLead } from '../src/lib/funding/live.ts';

const programmes = validateOpportunities(catalogue);
const now = new Date('2026-12-04T12:00:00Z');
const project: FundingProject = {
	amount: 8000,
	startDate: '2027-04-03',
	description: 'Youth football sessions',
	focus: 'sport',
	expense: 'activities',
	country: 'England',
	annualIncome: 59178
};
const lead = (url: string): LiveFundingLead => ({
	url,
	title: 'Source page',
	host: new URL(url).hostname,
	sourceKind: 'discovered',
	excerpt: 'Open to applications',
	pageReadAt: now.toISOString(),
	evidence: []
});

test('a web result cannot reintroduce a programme rejected by checked conditions', () => {
	const matches = matchProgrammes(programmes, { ...project, amount: 30000 }, now);
	const rejected = matches.find((m) => m.programme.id === 'sport-england-movement')!;
	const duplicateUrl = new URL(rejected.programme.sourceUrl);
	duplicateUrl.hostname = duplicateUrl.hostname.startsWith('www.')
		? duplicateUrl.hostname.slice(4)
		: `www.${duplicateUrl.hostname}`;
	duplicateUrl.pathname += '/';
	duplicateUrl.searchParams.set('utm_source', 'search');
	duplicateUrl.hash = 'apply';
	const duplicate = lead(duplicateUrl.href);
	const results = combineFundingResults(matches, [duplicate]);
	assert.equal(results.length, matches.length);
	const movement = results.find((r) => r.id === `programme:${rejected.programme.id}`)!;
	assert.equal(movement.category, 'not-fit');
	assert.equal(movement.kind, 'reviewed');
	if (movement.kind === 'reviewed') assert.equal(movement.source, duplicate);
	assert.ok(!results.filter((r) => r.category !== 'not-fit').some((r) => r.kind === 'discovered'));
});

test('duplicate source links merge without hiding different programmes at the same funder', () => {
	const matches = matchProgrammes(programmes, project, now);
	const source = matches[0].programme.sourceUrl;
	const another = new URL('/different-funding-programme', source).href;
	const results = combineFundingResults(matches, [
		lead(source),
		lead(another),
		lead(another + '?utm_campaign=demo')
	]);
	assert.equal(results.length, matches.length + 1);
	assert.equal(results.filter((r) => r.kind === 'discovered').length, 1);
	const first = results.find(
		(r) => r.kind === 'reviewed' && r.match.programme.sourceUrl === source
	);
	assert.ok(first?.kind === 'reviewed' && first.source?.pageReadAt);
});

test('new sources join one shortlist with unknown fit and preserve reviewed ordering', () => {
	const matches = matchProgrammes(programmes, project, now);
	const fresh = lead('https://new-funder.org/apply');
	const results = combineFundingResults(matches, [fresh]);
	const discovered = results.find((r) => r.kind === 'discovered')!;
	assert.equal(discovered.category, 'check');
	const checkedFits = matches.filter((m) => m.category === 'shortlist');
	assert.deepEqual(
		results.slice(0, checkedFits.length).map((r) => r.id),
		checkedFits.map((m) => `programme:${m.programme.id}`)
	);
	assert.ok(results.indexOf(discovered) <= checkedFits.length + 2);
	assert.deepEqual(
		results.filter((r) => r.kind === 'reviewed').map((r) => r.id),
		matches.map((m) => `programme:${m.programme.id}`)
	);
	assert.deepEqual(
		combineFundingResults(matches, []).map((r) => r.id),
		matches.map((m) => `programme:${m.programme.id}`)
	);
});
