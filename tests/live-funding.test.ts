import assert from 'node:assert/strict';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import catalogue from '../src/lib/data/opportunities.json' with { type: 'json' };
import { validateOpportunities } from '../src/lib/funding/opportunities.ts';
import { parseLiveInput } from '../src/lib/funding/live.ts';
import {
	discoverFunding,
	liveFundingSearch,
	pageEvidence,
	publicSourceUrl,
	LiveFundingError
} from '../src/lib/server/live-funding.ts';

const programmes = validateOpportunities(catalogue);
const input = {
	purpose: 'Football for young people',
	country: 'England' as const,
	area: 'London',
	amount: 8000
};
const now = new Date('2026-12-04T12:00:00Z');
const url = 'https://www.sportengland.org/funding-and-campaigns/our-funding/movement-fund';
const page =
	'Registered charities can apply for project grants. Grants of £300 to £15,000 are available for activities. Applications are open until 1 January 2020. This example has an OLD deadline: the application window must not be inferred as open.';
function database() {
	const sql = new DatabaseSync(':memory:');
	const db = {
		prepare(query: string) {
			let values: (string | number)[] = [];
			return {
				bind(...args: (string | number)[]) {
					values = args;
					return this;
				},
				async run() {
					return sql.prepare(query).run(...values);
				},
				async first() {
					return sql.prepare(query).get(...values) ?? null;
				}
			};
		}
	} as unknown as D1Database;
	return { db, sql };
}
function provider(partial = false) {
	const calls: { url: string; body: Record<string, unknown> }[] = [];
	const fetcher: typeof fetch = async (resource, options) => {
		calls.push({ url: String(resource), body: JSON.parse(options?.body as string) });
		return String(resource).endsWith('/search')
			? Response.json({
					results: [
						{ title: 'Movement Fund', url, content: 'Funding for physical activity.' },
						{
							title: 'Duplicate tracking link',
							url: url + '?utm_source=test#top',
							content: 'duplicate'
						},
						{
							title: 'New foundation',
							url: 'https://newfoundation.org/apply',
							content: 'Open applications in a search snippet alone are not proof.'
						},
						{ title: 'Social post', url: 'https://facebook.com/posts/123' },
						{ title: 'Unsafe', url: 'javascript:alert(1)' }
					]
				})
			: Response.json({
					results: [
						{ url, raw_content: page },
						...(!partial ? [{ url: 'https://newfoundation.org/apply', raw_content: page }] : [])
					],
					failed_results: partial
						? [{ url: 'https://newfoundation.org/apply', error: 'Timeout' }]
						: []
				});
	};
	return { calls, fetcher };
}

test('live requests require a purpose and sensible public search fields', () => {
	assert.deepEqual(parseLiveInput({ ...input, purpose: '  Football\nfor young people ' }), input);
	for (const change of [
		{ purpose: '' },
		{ purpose: '\u0000\u0000\u0000' },
		{ purpose: 'x'.repeat(2001) },
		{ amount: NaN },
		{ amount: 0 },
		{ area: 'x'.repeat(121) },
		{ country: 'Mars' }
	])
		assert.throws(() => parseLiveInput({ ...input, ...change }));
	for (const invalid of [
		'javascript:alert(1)',
		'http://example.org',
		'https://localhost',
		'https://127.0.0.1/x',
		'https://[::1]',
		'https://user:pass@example.org',
		'https://example.org:8443',
		'https://private.internal'
	])
		assert.equal(publicSourceUrl(invalid), null);
	assert.equal(
		publicSourceUrl('https://funder.org/apply/?utm_source=x&round=2#top'),
		'https://funder.org/apply?round=2'
	);
});

test('live discovery deduplicates and distinguishes page reads from search snippets', async () => {
	const { fetcher, calls } = provider(true);
	const result = await discoverFunding(input, 'unit-test-key', programmes, fetcher, now);
	assert.equal(result.results.length, 2);
	assert.equal(calls.length, 3);
	assert.equal(calls[0].body.include_domains_mode, 'restrict');
	assert.equal(calls[1].body.include_domains_mode, 'prefer');
	assert.equal(calls[0].body.include_answer, false);
	assert.equal(result.results[0].sourceKind, 'known-funder');
	assert.equal(result.results[0].pageReadAt, now.toISOString());
	assert.ok(result.results[0].evidence.some((e) => e.text.includes('2020')));
	assert.equal(result.results[1].sourceKind, 'discovered');
	assert.equal(result.results[1].pageReadAt, null);
	assert.deepEqual(result.results[1].evidence, []);
	assert.ok(result.notice?.includes('could not be read'));
	assert.equal(result.expiresAt, '2026-12-04T12:15:00.000Z');
	assert.ok(!JSON.stringify(result).includes('unit-test-key'));
	assert.ok(
		pageEvidence('Registered charities with income <£50,000 can apply for this grant.').some((e) =>
			e.text.includes('<£50,000')
		)
	);
});

test('one unavailable discovery source still returns usable results with a short cache', async () => {
	const { fetcher } = provider();
	const result = await discoverFunding(
		input,
		'unit-test-key',
		programmes,
		async (resource, options) => {
			const body = JSON.parse(options?.body as string);
			return body.include_domains_mode === 'restrict'
				? new Response('unavailable', { status: 503 })
				: fetcher(resource, options);
		},
		now
	);
	assert.equal(result.results.length, 2);
	assert.ok(result.results.every((r) => r.pageReadAt));
	assert.match(result.notice!, /Part of the web search/);
	assert.equal(result.expiresAt, '2026-12-04T12:15:00.000Z');
});

test('provider errors are safe and failed extraction preserves usable source links', async () => {
	await assert.rejects(
		() =>
			discoverFunding(
				input,
				'unit-test-key',
				programmes,
				async () => new Response('unit-test-key secret upstream body', { status: 401 }),
				now
			),
		(error: unknown) =>
			error instanceof LiveFundingError && !error.message.includes('unit-test-key')
	);
	const { fetcher } = provider();
	const partial = await discoverFunding(
		input,
		'unit-test-key',
		programmes,
		async (resource, options) =>
			String(resource).endsWith('/extract')
				? Response.json({ results: [], failed_results: [{ url }] })
				: fetcher(resource, options),
		now
	);
	assert.equal(partial.results.length, 2);
	assert.ok(partial.results.every((p) => p.pageReadAt === null && p.evidence.length === 0));
	await assert.rejects(
		() =>
			discoverFunding(
				input,
				'unit-test-key',
				programmes,
				async () => Response.json({ answer: 'No results array' }),
				now
			),
		/unreadable/
	);
});

test('identical live searches reuse persisted results and changing the budget makes a new query', async () => {
	const { db, sql } = database();
	const { fetcher, calls } = provider();
	try {
		const options = { db, input, apiKey: 'unit-test-key', programmes, fetcher, now };
		const first = await liveFundingSearch(options);
		assert.equal(first.cache, 'fresh');
		const cached = await liveFundingSearch({
			...options,
			input: { ...input, purpose: input.purpose.toUpperCase() },
			now: new Date('2026-12-04T13:00:00Z')
		});
		assert.equal(cached.cache, 'cached');
		assert.equal(cached.searchedAt, first.searchedAt);
		assert.equal(calls.length, 3);
		await liveFundingSearch({ ...options, input: { ...input, amount: 30000 } });
		assert.equal(calls.length, 6);
		assert.ok(
			!JSON.stringify(sql.prepare('SELECT * FROM funder_live_search_cache').all()).includes(
				'unit-test-key'
			)
		);
	} finally {
		sql.close();
	}
});

test('outages return labelled old results without renewing timestamps and reject expired fallbacks', async () => {
	const { db, sql } = database();
	const { fetcher } = provider();
	try {
		const options = { db, input, apiKey: 'unit-test-key', programmes, fetcher, now };
		const first = await liveFundingSearch(options);
		const failing: typeof fetch = async () => {
			throw new Error('Offline');
		};
		const fallback = await liveFundingSearch({
			...options,
			fetcher: failing,
			now: new Date('2026-12-05T12:00:00Z')
		});
		assert.equal(fallback.cache, 'stale');
		assert.equal(fallback.searchedAt, first.searchedAt);
		assert.ok(fallback.notice?.includes('earlier search'));
		await assert.rejects(
			() =>
				liveFundingSearch({ ...options, fetcher: failing, now: new Date('2026-12-12T12:00:00Z') }),
			/did not respond/
		);
	} finally {
		sql.close();
	}
});

test('missing credentials and the hourly guard never make a paid upstream request', async () => {
	const { db, sql } = database();
	const { fetcher, calls } = provider();
	try {
		await assert.rejects(
			() => liveFundingSearch({ db, input, programmes, fetcher, now }),
			/not connected/
		);
		assert.equal(calls.length, 0);
		sql.prepare('INSERT INTO funder_live_search_usage VALUES (?, ?)').run('2026-12-04T12', 30);
		await assert.rejects(
			() => liveFundingSearch({ db, input, programmes, fetcher, now, apiKey: 'unit-test-key' }),
			(error: unknown) => error instanceof LiveFundingError && error.status === 429
		);
		assert.equal(calls.length, 0);
	} finally {
		sql.close();
	}
});

test('concurrent identical requests share one discovery run', async () => {
	const { db, sql } = database();
	const { fetcher, calls } = provider();
	try {
		const options = { db, input, programmes, fetcher, now, apiKey: 'unit-test-key' };
		const results = await Promise.all([liveFundingSearch(options), liveFundingSearch(options)]);
		assert.deepEqual(results[0].results, results[1].results);
		assert.equal(results[0].searchedAt, results[1].searchedAt);
		assert.equal(calls.length, 3);
	} finally {
		sql.close();
	}
});
