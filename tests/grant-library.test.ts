import assert from 'node:assert/strict';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { libraryQuery, searchLibrary } from '../src/lib/server/grant-library.ts';

test('library search treats input as literal words and validates pagination and year', () => {
	assert.equal(
		libraryQuery(new URLSearchParams({ q: 'boxing OR "food"' })).search,
		'"boxing"* AND "OR"* AND "food"*'
	);
	for (const params of [{ page: '0' }, { page: '1.5' }, { year: '2026 OR 1=1' }, { q: '***' }]) {
		assert.throws(() => libraryQuery(new URLSearchParams(params)));
	}
});

test('full-text library queries search all recipients, filter years, and paginate without duplicates', async () => {
	const db = new DatabaseSync(':memory:');
	const table = 'grant_library_0123456789abcdef';
	db.exec(`CREATE TABLE grant_library_meta(key TEXT, value TEXT);
		CREATE TABLE ${table}(id TEXT PRIMARY KEY, title TEXT, description TEXT, recipient_name TEXT, funder_name TEXT, programme TEXT, award_date TEXT);
		CREATE VIRTUAL TABLE ${table}_fts USING fts5(title, description, recipient_name, funder_name, programme, content='${table}', content_rowid='rowid');`);
	db.prepare('INSERT INTO grant_library_meta VALUES (?,?)').run(
		'active',
		JSON.stringify({ table })
	);
	const insert = db.prepare(`INSERT INTO ${table} VALUES (?,?,?,?,?,?,?)`);
	for (let i = 0; i < 30; i++)
		insert.run(
			`grant-${i.toString().padStart(2, '0')}`,
			'Boxing club',
			'Youth sport',
			'Outside peer cohort',
			'Funder',
			'Movement',
			'2026-01-01'
		);
	insert.run(
		'older',
		'Boxing club',
		'Older award',
		'Another recipient',
		'Funder',
		'Sport',
		'2025-01-01'
	);
	db.exec(`INSERT INTO ${table}_fts(${table}_fts) VALUES ('rebuild')`);
	const adapter = {
		prepare(sql: string) {
			let bindings: (string | number)[] = [];
			return {
				bind(...args: (string | number)[]) {
					bindings = args;
					return this;
				},
				async first() {
					return db.prepare(sql).get(...bindings) ?? null;
				},
				async all() {
					return { results: db.prepare(sql).all(...bindings) };
				}
			};
		}
	} as unknown as D1Database;
	try {
		const first = await searchLibrary(adapter, new URLSearchParams({ q: 'boxing', year: '2026' }));
		const second = await searchLibrary(
			adapter,
			new URLSearchParams({ q: 'boxing', year: '2026', page: '2' })
		);
		assert.equal(first?.total, 30);
		assert.equal(first?.awards.length, 25);
		assert.equal(second?.awards.length, 5);
		assert.equal(new Set([...first!.awards, ...second!.awards].map((r) => r.id)).size, 30);
		const all = await searchLibrary(adapter, new URLSearchParams());
		assert.equal(all?.total, 31);
	} finally {
		db.close();
	}
});
