import assert from 'node:assert/strict';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { parseFunderRequest, recommendFunders } from '../src/lib/server/funders.ts';
import { opportunityStatus, validateOpportunities } from '../src/lib/funding/opportunities.ts';
import catalogue from '../src/lib/data/opportunities.json' with { type: 'json' };

test('peer handoff validates and deduplicates IDs without accepting SQL', () => {
	assert.deepEqual(parseFunderRequest({ charityId: 'GB-CHC-1', peerIds: ['GB-CHC-1', 'GB-CHC-2', 'GB-CHC-2'] }), { charityId: 'GB-CHC-1', peerIds: ['GB-CHC-2'] });
	for (const value of [null, { peerIds: [] }, { peerIds: ['x);DROP TABLE'] }, { peerIds: Array(31).fill('x') }, { charityId: 'x', peerIds: ['x'] }])
		assert.throws(() => parseFunderRequest(value));
});

test('funders count unique external peers, exclude all-time existing relationships, and return current programmes', async () => {
	const db = new DatabaseSync(':memory:');
	const table = 'grant_library_0123456789abcdef';
	db.exec(`CREATE TABLE grant_library_meta(key TEXT, value TEXT);
		CREATE TABLE ${table}(id TEXT PRIMARY KEY, recipient_id TEXT, recipient_name TEXT, funder_id TEXT, funder_name TEXT, award_date TEXT, currency TEXT, amount REAL);`);
	db.prepare('INSERT INTO grant_library_meta VALUES (?,?)').run('active', JSON.stringify({ table, observedThrough: '2026-12-04', attribution: 'Test source' }));
	const add = (id: string, recipient: string, funder: string, date='2026-01-01', currency='GBP') => db.prepare(`INSERT INTO ${table} VALUES (?,?,?,?,?,?,?,?)`).run(id, recipient, recipient, funder, funder, date, currency, 100);
	add('1', 'peer1', 'broad'); add('2', 'peer2', 'broad');
	add('3', 'peer1', 'repeat'); add('4', 'peer1', 'repeat', '2026-11-01');
	add('5', 'target', 'existing', '2000-01-01'); add('6', 'peer1', 'existing');
	add('7', 'peer1', 'old', '2020-01-01'); add('8', 'peer1', 'future', '2027-01-01');
	add('9', 'peer1', 'non-gbp', '2026-01-01', 'EUR');
	const adapter = { prepare(sql: string) {
		let bindings: (string | number)[] = [];
		return {
			bind(...values: (string | number)[]) { bindings = values; return this; },
			async first() { return db.prepare(sql).get(...bindings) ?? null; },
			async all() { return { results: db.prepare(sql).all(...bindings) }; }
		};
	} } as unknown as D1Database;
	try {
		const programme = { ...validateOpportunities(catalogue)[0], funderId: 'broad' };
		const result = await recommendFunders(adapter, { charityId: 'target', peerIds: ['peer1', 'peer2', 'peer1', 'no-history'] }, [programme], new Date('2026-12-20T00:00:00Z'));
		assert.deepEqual(result?.funders.map((f) => [f.funderId, f.peerCount]), [['broad', 2], ['repeat', 1]]);
		assert.deepEqual(result?.matchedPeerIds, ['peer1', 'peer2']);
		assert.equal(result?.funders[1].evidence[0].id, '4');
		assert.equal(result?.funders[0].opportunities[0].currentStatus, 'needs-review');
		const unknown = await recommendFunders(adapter, { peerIds: ['peer1'] }, []);
		assert.equal(unknown?.existingFundersExcluded, false);
		assert.ok(unknown?.funders.some((f) => f.funderId === 'existing'));
		// A programme can belong to a funder outside the five most popular historical leads.
		for (let i = 0; i < 6; i++) add(`extra-${i}`, 'peer1', `extra-${i}`);
		const five = await recommendFunders(adapter, { peerIds: ['peer1'] }, []);
		const candidates = await recommendFunders(adapter, { peerIds: ['peer1'] }, [], new Date('2026-12-04'), 300);
		assert.equal(five?.funders.length, 5);
		assert.equal(candidates?.funders.length, 9);
		assert.ok(candidates?.funders.some((f) => !five?.funders.some((top) => top.funderId === f.funderId)));
		await assert.rejects(() => recommendFunders(adapter, { peerIds: ['peer1'] }, [], new Date(), 301));
		db.exec('DROP TABLE grant_library_meta');
		assert.equal(await recommendFunders(adapter, { peerIds: ['peer1'] }, []), null);
	} finally { db.close(); }
});

test('programme review expiry and exact deadline are enforced on read', () => {
	const p = validateOpportunities(catalogue)[0];
	assert.equal(opportunityStatus(p, new Date('2026-12-04T10:00:00Z')), 'open');
	assert.equal(opportunityStatus(p, new Date('2026-12-18T00:00:00Z')), 'needs-review');
	assert.equal(opportunityStatus({ ...p, deadlineAt: '2026-12-05T12:00:00Z' }, new Date('2026-12-05T12:00:00Z')), 'closed');
});
