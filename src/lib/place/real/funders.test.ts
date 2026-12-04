import { beforeEach, describe, expect, it } from 'vitest';
import {
	charityNumber,
	clearFundersCache,
	commonFunders,
	funderName,
	fundersIndex,
	getFunders,
	provenance,
	publisherLicences,
	shardKey
} from './funders.js';

const COLUMNS = [
	'funder_id',
	'grants_5y',
	'amount_5y_gbp',
	'grants_all',
	'amount_all_gbp',
	'first_year',
	'last_year'
];

/** Tiny fixture in the published file shapes. */
const FILES: Record<string, unknown> = {
	'/place/data/funders/index.json': {
		as_of: '2026-12-04',
		columns: COLUMNS,
		currency: 'GBP',
		shard: {
			key: 'charity number modulo 100, two digits',
			path: 'by-recipient/{key}.json',
			count: 100
		},
		source_sha256: 'abc',
		statistics: { kept_awards: 9 },
		windows: {
			'5y': { start: '2021-12-05', end_exclusive: '2026-12-05', label: 'five years' },
			all: { start: null, end_exclusive: '2026-12-05', label: 'all' }
		}
	},
	'/place/data/funders/funders.json': {
		'GB-CHC-1035628': 'City Bridge Foundation',
		'360G-tnlcomfund': 'The National Lottery Community Fund',
		'GB-CHC-1093663': 'Trust For London'
	},
	'/place/data/funders/by-recipient/83.json': {
		columns: COLUMNS,
		recipients: {
			'GB-CHC-1164883': [
				['GB-CHC-1035628', 2, 120000, 3, 150000, 2019, 2024],
				['360G-tnlcomfund', 1, 10000, 1, 10000, 2023, 2023],
				// Only before the five-year window: zero in 5y is a real zero, not missing.
				['GB-CHC-1093663', 0, 0, 2, 40000, 2012, 2015],
				['GB-UNKNOWN-1', 1, 500, 1, 500, 2022, 2022]
			]
		}
	},
	// Columns in a different order: the loader must read by header, not by position.
	'/place/data/funders/by-recipient/05.json': {
		columns: [
			'last_year',
			'first_year',
			'funder_id',
			'amount_all_gbp',
			'grants_all',
			'amount_5y_gbp',
			'grants_5y'
		],
		recipients: {
			'GB-CHC-205': [
				[2025, 2010, 'GB-CHC-1035628', 90000, 4, 30000, 1],
				[2014, 2014, 'GB-CHC-1093663', 5000, 1, 0, 0]
			]
		}
	},
	'/place/data/funders/by-recipient/00.json': { columns: COLUMNS, recipients: {} },
	'/place/data/funders/licences.json': {
		columns: ['publisher', 'licence_url', 'awards', 'funder_ids'],
		rows: [
			[
				'City Bridge Foundation',
				'https://creativecommons.org/licenses/by/4.0/',
				5,
				['GB-CHC-1035628']
			]
		]
	},
	'/place/data/funders/provenance.json': [
		{
			source_id: 'grantnav-london',
			title: 'GrantNav London regional export',
			publisher: '360Giving',
			source_url: 'https://grantnav.threesixtygiving.org/region/London.csv',
			licence: 'CC BY-SA 4.0',
			attribution: 'Contains data from GrantNav, a 360Giving application, under CC BY-SA 4.0.',
			retrieved_at: '2026-12-04T15:50:27+00:00',
			as_of: '2026-12-04',
			resolution: 'organisation',
			evidence_type: 'administrative_count'
		}
	]
};

let requests: string[] = [];
let failNext = new Set<string>();

const fakeFetch = (async (input: RequestInfo | URL) => {
	const url = String(input);
	requests.push(url);
	if (failNext.has(url)) {
		failNext.delete(url);
		return new Response('boom', { status: 503 });
	}
	if (!(url in FILES)) return new Response('not found', { status: 404 });
	return new Response(JSON.stringify(FILES[url]), {
		headers: { 'content-type': 'application/json' }
	});
}) as typeof fetch;

beforeEach(() => {
	clearFundersCache();
	requests = [];
	failNext = new Set();
});

describe('charity ids and sharding', () => {
	it('parses GB-CHC ids and bare numbers, rejects others', () => {
		expect(charityNumber('GB-CHC-1164883')).toBe(1164883);
		expect(charityNumber(' gb-chc-01164883 ')).toBe(1164883);
		expect(charityNumber('205')).toBe(205);
		expect(charityNumber('GB-COH-01234567')).toBeNull();
		expect(charityNumber('GB-CHC-0')).toBeNull();
		expect(charityNumber('')).toBeNull();
	});

	it('shards by the last two digits of the charity number', () => {
		expect(shardKey('GB-CHC-1164883')).toBe('83');
		expect(shardKey('GB-CHC-205')).toBe('05');
		expect(shardKey('1000')).toBe('00');
		expect(shardKey('nope')).toBeNull();
	});
});

describe('getFunders', () => {
	it('returns typed rows with names from the right shard', async () => {
		const funders = await getFunders('GB-CHC-1164883', fakeFetch);
		expect(requests).toContain('/place/data/funders/by-recipient/83.json');
		expect(funders).toHaveLength(4);
		expect(funders![0]).toEqual({
			funderId: 'GB-CHC-1035628',
			funderName: 'City Bridge Foundation',
			grants5y: 2,
			amount5yGbp: 120000,
			grantsAll: 3,
			amountAllGbp: 150000,
			firstYear: 2019,
			lastYear: 2024
		});
	});

	it('keeps real zeros as 0 and unknown names as null', async () => {
		const funders = (await getFunders('1164883', fakeFetch))!;
		const old = funders.find((f) => f.funderId === 'GB-CHC-1093663')!;
		expect(old.grants5y).toBe(0);
		expect(old.amount5yGbp).toBe(0);
		expect(old.grantsAll).toBe(2);
		expect(funders.find((f) => f.funderId === 'GB-UNKNOWN-1')!.funderName).toBeNull();
	});

	it('reads columns by header, not position', async () => {
		const funders = (await getFunders('GB-CHC-205', fakeFetch))!;
		expect(requests).toContain('/place/data/funders/by-recipient/05.json');
		expect(funders[0]).toMatchObject({
			funderId: 'GB-CHC-1035628',
			grants5y: 1,
			amount5yGbp: 30000,
			grantsAll: 4,
			amountAllGbp: 90000,
			firstYear: 2010,
			lastYear: 2025
		});
	});

	it('returns [] for a charity with no awards and null for an invalid id (without fetching)', async () => {
		expect(await getFunders('GB-CHC-1000', fakeFetch)).toEqual([]);
		requests = [];
		expect(await getFunders('GB-COH-123', fakeFetch)).toBeNull();
		expect(requests).toEqual([]);
	});

	it('caches each file and shares in-flight requests', async () => {
		await Promise.all([
			getFunders('GB-CHC-1164883', fakeFetch),
			getFunders('GB-CHC-1164883', fakeFetch)
		]);
		await getFunders('GB-CHC-1164883', fakeFetch);
		expect(requests.filter((u) => u.endsWith('/83.json'))).toHaveLength(1);
		expect(requests.filter((u) => u.endsWith('/funders.json'))).toHaveLength(1);
	});

	it('rejects on HTTP errors and retries after a failure', async () => {
		failNext.add('/place/data/funders/by-recipient/83.json');
		await expect(getFunders('GB-CHC-1164883', fakeFetch)).rejects.toThrow(/HTTP 503/);
		expect(await getFunders('GB-CHC-1164883', fakeFetch)).toHaveLength(4);
		await expect(getFunders('GB-CHC-1234599', fakeFetch)).rejects.toThrow(/HTTP 404/);
	});
});

describe('commonFunders', () => {
	it('lists funders documented for both charities in the last five years', async () => {
		const shared = (await commonFunders('GB-CHC-1164883', 'GB-CHC-205', '5y', fakeFetch))!;
		expect(shared).toEqual([
			{
				funderId: 'GB-CHC-1035628',
				funderName: 'City Bridge Foundation',
				status: 'documented',
				window: '5y',
				a: { grants: 2, amountGbp: 120000 },
				b: { grants: 1, amountGbp: 30000 },
				grants: 3,
				amountGbp: 150000
			}
		]);
	});

	it('includes older shared funders in the all-years window, ranked by combined grants', async () => {
		const shared = (await commonFunders('GB-CHC-1164883', 'GB-CHC-205', 'all', fakeFetch))!;
		expect(shared.map((s) => s.funderId)).toEqual(['GB-CHC-1035628', 'GB-CHC-1093663']);
		expect(shared[1]).toMatchObject({
			funderName: 'Trust For London',
			a: { grants: 2, amountGbp: 40000 },
			b: { grants: 1, amountGbp: 5000 },
			status: 'documented'
		});
	});

	it('defaults to five years, returns [] with no overlap and null for an invalid id', async () => {
		expect(
			(await commonFunders('GB-CHC-1164883', 'GB-CHC-205', undefined, fakeFetch))!
		).toHaveLength(1);
		expect(await commonFunders('GB-CHC-1164883', 'GB-CHC-1000', '5y', fakeFetch)).toEqual([]);
		expect(await commonFunders('GB-CHC-1164883', 'not-a-charity', '5y', fakeFetch)).toBeNull();
	});
});

describe('names, index, licences and provenance', () => {
	it('looks up funder names', async () => {
		expect(await funderName('360G-tnlcomfund', fakeFetch)).toBe(
			'The National Lottery Community Fund'
		);
		expect(await funderName('GB-CHC-999', fakeFetch)).toBeNull();
		expect(await funderName('constructor', fakeFetch)).toBeNull();
	});

	it('exposes the index windows', async () => {
		const index = await fundersIndex(fakeFetch);
		expect(index.windows['5y'].start).toBe('2021-12-05');
		expect(index.windows.all.start).toBeNull();
	});

	it('maps publisher licences', async () => {
		expect(await publisherLicences(fakeFetch)).toEqual([
			{
				publisher: 'City Bridge Foundation',
				licenceUrl: 'https://creativecommons.org/licenses/by/4.0/',
				awards: 5,
				funderIds: ['GB-CHC-1035628']
			}
		]);
	});

	it('returns provenance objects', async () => {
		const sources = await provenance(fakeFetch);
		expect(sources[0]).toMatchObject({
			source_id: 'grantnav-london',
			evidence_type: 'administrative_count'
		});
	});
});
