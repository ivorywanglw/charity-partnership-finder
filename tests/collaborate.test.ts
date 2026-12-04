import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assess, complementsBetween, detectServices, score } from '../src/lib/collaborate/match.ts';

test('youth employment + youth mental health pair scores as expected', () => {
	const c = assess(
		{ text: 'Employment support and skills training for young people' },
		{ text: 'Counselling and mental health support for young people', distanceMiles: 1.2, purposeFitPct: 40 }
	);
	const v = Object.fromEntries(c.map((x) => [x.key, x.value]));
	assert.equal(v.complementarity, 1);
	assert.equal(v.geography, 1);
	assert.equal(v.mission, 0.5);
	// mission 0.5, beneficiaries 0.5 (young people), geography 1, complementarity 1, need 0.5
	assert.equal(score(c), 75);
	c.find((x) => x.key === 'mission')!.value = 1;
	c.find((x) => x.key === 'beneficiaries')!.value = 1;
	assert.equal(score(c), 95);
});

test('the same service is similarity, not complementarity', () => {
	assert.deepEqual(complementsBetween(['food'], ['food']), []);
	assert.equal(complementsBetween(['food'], ['debt'])[0].collaboration, 'Poverty reduction');
	assert.equal(complementsBetween(['debt'], ['food'])[0].mine, 'debt');
});

test('services come from plain keywords', () => {
	assert.deepEqual(detectServices('A food bank offering debt advice').sort(), ['debt', 'food']);
});

test('score is a weighted sum on a 0–100 scale', () => {
	assert.equal(score([{ weight: 0.3, value: 1 }, { weight: 0.2, value: 0.5 }]), 40);
});

import { eligibility, fundingTogether, warmRoutes } from '../src/lib/collaborate/funding.ts';

const prog = (over: Record<string, unknown> = {}) =>
	({
		id: 'p1',
		funderId: 'f1',
		title: 'Youth partnership fund',
		status: 'open',
		amount: '£20k–£50k',
		eligibility: 'Projects for young people improving mental health and employment.',
		sourceUrl: 'https://example.org',
		reviewedAt: '2026-12-01',
		reviewWithinDays: 30,
		deadlineAt: null,
		sourceSha256: null,
		conditions: { countries: ['England'], incomeMax: 1000000, toConfirm: 'x' },
		...over
	}) as never;
const now = new Date('2026-12-04T00:00:00Z');
const lead = { name: 'Youth Jobs', purpose: 'Employment support for young people', income: 200000 };
const partner = { name: 'Mind Youth', purpose: 'Mental health counselling for young people', income: 90000 };

test('any failed eligibility check excludes a programme', () => {
	const r = fundingTogether([prog(), prog({ id: 'p2', status: 'closed' })], lead, partner, now);
	assert.equal(r.eligible.length, 1);
	assert.equal(r.excluded[0].programme.id, 'p2');
});

test('partnership wording passes; missing rules stay unknown', () => {
	const g = eligibility(prog({ title: 'General fund', eligibility: 'Community projects.', conditions: undefined }), lead, now);
	assert.equal(g.find((x) => x.key === 'partnership')!.status, 'unknown');
	assert.equal(g.find((x) => x.key === 'area')!.status, 'unknown');
	assert.equal(eligibility(prog(), lead, now).find((x) => x.key === 'partnership')!.status, 'pass');
});

test('lead income over the limit fails', () => {
	const g = eligibility(prog(), { ...lead, income: 2000000 }, now);
	assert.equal(g.find((x) => x.key === 'lead')!.status, 'fail');
});

test('warm routes find funders who funded either member', () => {
	const w = warmRoutes(
		[{ funderId: 'f1', peerCount: 1, evidence: [{ recipient_name: 'MIND YOUTH', amount: 1, award_date: '2024-01-01', source_url: '' }] }],
		[lead, partner]
	);
	assert.deepEqual(w, [{ funderId: 'f1', funded: ['Mind Youth'] }]);
});
