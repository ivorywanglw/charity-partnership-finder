import assert from 'node:assert/strict';
import test from 'node:test';
import catalogue from '../src/lib/data/opportunities.json' with { type: 'json' };
import { validateOpportunities } from '../src/lib/funding/opportunities.ts';
import {
	assessProgramme,
	matchProgrammes,
	validateProject,
	type FundingProject
} from '../src/lib/funding/matching.ts';
import { fundingContext, fundingLink } from '../src/lib/funding/handoff.ts';

const now = new Date('2026-12-04T12:00:00Z');
const programmes = validateOpportunities(catalogue);
const p = (id: string) => programmes.find((p) => p.id === id)!;
const project: FundingProject = {
	amount: 8000,
	startDate: '2027-04-03',
	description: 'Youth sport sessions',
	focus: 'sport',
	expense: 'activities',
	country: 'England',
	annualIncome: 59178
};
const assess = (id: string, changes: Partial<FundingProject> = {}) =>
	assessProgramme(p(id), { ...project, ...changes }, now);
const check = (id: string, key: string, changes: Partial<FundingProject> = {}) =>
	assess(id, changes).checks.find((c) => c.key === key)!;

test('an £8k sports project is shortlisted; a £30k request cannot be rescued by many peer grants', () => {
	assert.equal(assess('sport-england-movement').category, 'shortlist');
	assert.equal(assess('sport-england-movement', { amount: 30000 }).category, 'not-fit');
	const results = matchProgrammes(programmes, { ...project, amount: 30000 }, now, [
		{ funderId: 'GB-COH-RC000766', peerCount: 30, evidence: [] }
	]);
	assert.notEqual(results[0].programme.id, 'sport-england-movement');
	assert.equal(
		results.find((r) => r.programme.id === 'sport-england-movement')!.category,
		'not-fit'
	);
});

test('hard grant boundaries and expense exclusions are programme-specific', () => {
	for (const [amount, status] of [
		[299, 'fail'],
		[300, 'pass'],
		[15000, 'pass'],
		[15001, 'fail']
	] as const)
		assert.equal(check('sport-england-movement', 'amount', { amount }).status, status);
	assert.equal(check('garfield-weston-regular', 'amount', { amount: 100000 }).status, 'fail');
	assert.equal(check('tnl-awards-for-all-england', 'amount', { amount: 20000 }).status, 'pass');
	assert.equal(
		check('tnl-reaching-communities-england', 'amount', { amount: 20000 }).status,
		'fail'
	);
	assert.equal(check('clothworkers-open', 'expense', { expense: 'core' }).status, 'fail');
	assert.equal(check('clothworkers-open', 'expense', { expense: 'capital' }).status, 'pass');
	assert.equal(check('sport-england-movement', 'expense', { expense: 'core' }).status, 'unknown');
});

test('annual and typical ranges never become hard total-request limits', () => {
	assert.equal(check('bbc-project', 'amount', { amount: 60000 }).status, 'unknown');
	assert.equal(check('yapp-core', 'amount', { amount: 9000 }).status, 'unknown');
	assert.equal(check('hedley-projects', 'amount', { amount: 10000 }).status, 'unknown');
	assert.equal(check('jlc-open', 'amount', { amount: 60000 }).status, 'unknown');
});

test('lead time separates hard minimums from indicative decision times', () => {
	assert.equal(
		check('sport-england-movement', 'timing', { startDate: '2027-02-26' }).status,
		'pass'
	);
	assert.equal(
		check('sport-england-movement', 'timing', { startDate: '2027-02-25' }).status,
		'fail'
	);
	assert.equal(
		check('tnl-awards-for-all-england', 'timing', { startDate: '2026-12-10' }).status,
		'unknown'
	);
	assert.equal(
		assess('tnl-awards-for-all-england', { startDate: '2026-12-10', focus: 'community' }).category,
		'check'
	);
});

test('country, income thresholds and request-size-dependent limits are checked without inventing expenditure', () => {
	assert.equal(check('sport-england-movement', 'location', { country: 'Scotland' }).status, 'fail');
	assert.equal(
		check('clothworkers-open', 'income', { amount: 15000, annualIncome: 2000000 }).status,
		'fail'
	);
	assert.equal(
		check('clothworkers-open', 'income', { amount: 15001, annualIncome: 2000000 }).status,
		'pass'
	);
	assert.equal(
		check('clothworkers-open', 'income', { amount: 30000, annualIncome: 10000000 }).status,
		'fail'
	);
	assert.equal(check('paul-hamlyn-youth', 'income').status, 'fail');
	assert.equal(check('paul-hamlyn-youth', 'income', { annualIncome: null }).status, 'unknown');
	assert.ok(!assess('yapp-core').checks.some((c) => c.key === 'income'));
});

test('unknown information is not a match or a rejection; stale rules cannot reject a request', () => {
	const { conditions, ...unstructured } = p('sport-england-movement');
	const unknown = assessProgramme(unstructured, project, now);
	assert.equal(unknown.category, 'check');
	assert.equal(unknown.checks.find((c) => c.key === 'amount')!.status, 'unknown');
	const expired = assessProgramme(
		p('sport-england-movement'),
		{ ...project, amount: 30000 },
		new Date('2026-12-18T00:00:00Z')
	);
	assert.equal(expired.category, 'check');
	assert.ok(!expired.checks.some((c) => c.status === 'fail'));
	assert.equal(assess('city-bridge-access-to-justice').category, 'not-fit');
	assert.equal(check('heritage-10k-250k', 'focus').status, 'unknown');
});

test('peer handoff round-trips identifiers and income; malformed URL inputs are discarded', () => {
	const url = new URL(
		fundingLink({ id: 'GB-CHC-1', name: 'Club & Community', income: 50000 }, [
			{ id: 'GB-CHC-2' },
			{ id: 'GB-CHC-2' }
		]),
		'https://example.org'
	);
	const context = fundingContext(url.searchParams);
	assert.deepEqual(context.peerIds, ['GB-CHC-2']);
	assert.equal(context.name, 'Club & Community');
	assert.equal(context.annualIncome, 50000);
	assert.deepEqual(
		fundingContext(new URLSearchParams('peer=bad%20id&income=NaN&charityId=bad%20id')).peerIds,
		[]
	);
	assert.equal(fundingContext(new URLSearchParams('income=NaN')).annualIncome, null);
});

test('invalid or incomplete requests cannot quietly produce recommendations', () => {
	for (const change of [
		{ amount: NaN },
		{ amount: -1 },
		{ startDate: '2027-02-30' },
		{ startDate: '2026-12-03' },
		{ annualIncome: -1 }
	])
		assert.throws(() => validateProject({ ...project, ...change }, now));
});
