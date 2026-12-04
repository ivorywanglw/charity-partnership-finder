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
