import { describe, expect, it } from 'vitest';
import { LONDON_BOROUGHS } from '#lib/place/boroughs.js';
import { COMPLEMENTARY_ACTIVITIES, complementaryPair } from './complementary.js';
import { getCollaborationSuggestions, type CollaborationResult } from './data.js';
import {
	CSV_COLUMNS,
	REASON_GROUPS,
	REASON_META,
	buildGroups,
	groupToCsv,
	orderNote,
	reasonOf,
	showOnMapLayers,
	type Reason,
	type ReasonKind,
	type Suggestion
} from './logic.js';

const FOCUS = 'ew/1234567';

function fixture(
	id: string,
	name: string,
	national: boolean,
	reasons: [ReasonKind, number][]
): Suggestion {
	return {
		charity: {
			id,
			name,
			number: `DEMO-${id}`,
			lat: 51.5,
			lng: -0.1,
			boroughs: ['Hackney'],
			national,
			type: 'charity',
			activityLabel: 'Debt advice'
		},
		reasons: reasons.map(
			([kind, rawValue]): Reason => ({
				kind,
				status: REASON_META[kind].status,
				evidence: `Evidence for ${name}`,
				sourceLabel: 'Source',
				sourceUrl: 'https://example.org/',
				rawValue,
				rawValueLabel: REASON_META[kind].rawValueLabel
			})
		),
		warmRoute: null,
		illustrative: true
	};
}

async function allBoroughs(includeNational: boolean, periodYears = 5): Promise<CollaborationResult[]> {
	return Promise.all(
		LONDON_BOROUGHS.map((b) => getCollaborationSuggestions(FOCUS, { borough: b.code, periodYears, includeNational }))
	);
}

function keysDeep(value: unknown, out = new Set<string>()): Set<string> {
	if (Array.isArray(value)) value.forEach((v) => keysDeep(v, out));
	else if (value && typeof value === 'object')
		for (const [k, v] of Object.entries(value)) {
			out.add(k);
			keysDeep(v, out);
		}
	return out;
}

describe('national charities', () => {
	it('are hidden by default in the pure grouping', () => {
		const items = [
			fixture('a', 'Local Money Advice', false, [['shared_funders', 2]]),
			fixture('b', 'National Money Advice UK', true, [['shared_funders', 3]])
		];
		const hidden = buildGroups(items, { includeNational: false });
		const shown = buildGroups(items, { includeNational: true });
		const funders = (g: typeof hidden) => g.find((x) => x.kind === 'shared_funders')!.items.map((s) => s.charity.id);
		expect(funders(hidden)).toEqual(['a']);
		expect(funders(shown)).toEqual(['b', 'a']);
	});

	it('are hidden by default in every borough, and appear when switched on', async () => {
		const off = await allBoroughs(false);
		for (const r of off)
			for (const g of r.groups) expect(g.items.filter((s) => s.charity.national)).toEqual([]);
		expect(off.some((r) => r.hiddenNational > 0)).toBe(true);
		const on = await allBoroughs(true);
		expect(on.some((r) => r.groups.some((g) => g.items.some((s) => s.charity.national)))).toBe(true);
	});
});

describe('board connections', () => {
	it('never output trustee names or IDs, only a count', async () => {
		const results = await allBoroughs(true);
		const keys = keysDeep(results);
		for (const k of keys) expect(k).not.toMatch(/trustee|person|director|officer/i);

		const board = results.flatMap((r) => r.groups.find((g) => g.kind === 'shared_board')!.items);
		expect(board.length).toBeGreaterThan(0);
		for (const s of board) {
			const r = reasonOf(s, 'shared_board')!;
			expect(r.evidence).toMatch(/^\d+ shared trustees? \(count only\)\.$/);
			expect(Number.isInteger(r.rawValue)).toBe(true);
		}
		for (const r of results)
			for (const g of r.groups) {
				const csv = groupToCsv(g);
				expect(csv.split('\r\n')[0]).not.toMatch(/trustee/i);
			}
	});
});

describe('order inside a group', () => {
	it('follows the group’s own raw value, then name', () => {
		const items = [
			fixture('a', 'Bravo', false, [['referral', 2.4], ['shared_funders', 1]]),
			fixture('b', 'Alpha', false, [['referral', 0.6], ['shared_funders', 3]]),
			fixture('c', 'Charlie', false, [['referral', 2.4], ['shared_funders', 3]])
		];
		const groups = buildGroups(items, { includeNational: false });
		const ids = (k: ReasonKind) => groups.find((g) => g.kind === k)!.items.map((s) => s.charity.name);
		expect(ids('referral')).toEqual(['Alpha', 'Bravo', 'Charlie']); // nearest first
		expect(ids('shared_funders')).toEqual(['Alpha', 'Charlie', 'Bravo']); // most first
		// Each card leads with the reason of the group it sits in.
		expect(groups.find((g) => g.kind === 'shared_funders')!.items[0].reasons[0].kind).toBe('shared_funders');
	});

	it('is monotonic in generated data, and the UI note names the value', async () => {
		for (const r of await allBoroughs(true, 10))
			for (const g of r.groups) {
				const values = g.items.map((s) => reasonOf(s, g.kind)!.rawValue);
				const sorted = [...values].sort((a, b) => (g.direction === 'asc' ? a - b : b - a));
				expect(values).toEqual(sorted);
				expect(orderNote(g)).toContain(g.rawValueLabel.toLowerCase());
				expect(orderNote(g)).toContain('no combined score');
			}
	});

	it('has no score field anywhere', async () => {
		const keys = keysDeep(await allBoroughs(true));
		for (const k of keys) expect(k).not.toMatch(/score|rank/i);
	});
});

describe('CSV export', () => {
	it('has a header, one row per item, escaping and a formula guard', () => {
		const tricky = fixture('x', 'Quote "and", comma\nnewline', false, [['local_hub', 1]]);
		tricky.reasons[0].evidence = '=HYPERLINK("bad")';
		const group = buildGroups([tricky], { includeNational: false }).find((g) => g.kind === 'local_hub')!;
		const csv = groupToCsv(group);
		const [header] = csv.split('\r\n');
		expect(header).toBe(CSV_COLUMNS.join(','));
		expect(csv).toContain('"Quote ""and"", comma\nnewline"');
		expect(csv).toContain(`"'=HYPERLINK(""bad"")"`);
		expect(csv.trimEnd().split('\r\n')).toHaveLength(2);
		expect(csv.trimEnd().endsWith(',true')).toBe(true); // illustrative column
	});
});

describe('rules', () => {
	it('every group carries illustrative provenance', async () => {
		const [r] = await allBoroughs(false);
		expect(r.groups.map((g) => g.kind)).toEqual(REASON_GROUPS.map((g) => g.kind));
		for (const g of r.groups) expect(g.provenance.some((p) => p.evidence_type === 'illustrative')).toBe(true);
	});

	it('referral items only use Open Sessions or CQC style listings, never Kingston or Hounslow data', async () => {
		const referrals = (await allBoroughs(true)).flatMap((r) =>
			r.groups.flatMap((g) => g.items.flatMap((s) => s.reasons.filter((x) => x.kind === 'referral')))
		);
		expect(referrals.length).toBeGreaterThan(0);
		for (const r of referrals) {
			expect(r.status).toBe('inferred');
			expect(r.sourceUrl).toMatch(/^https:\/\/(opensessions\.io|www\.cqc\.org\.uk)\//);
			expect(`${r.sourceLabel} ${r.evidence}`).not.toMatch(/kingston|hounslow/i);
			expect(r.confidence).toBeGreaterThan(0);
		}
	});

	it('map layers are illustrative and keep the reason status for line style', () => {
		const s = fixture('r', 'Riverside', false, [['referral', 1.2]]);
		const layers = showOnMapLayers({ lat: 51.5, lng: -0.1, label: 'Your nearest listed service' }, s, 'referral');
		expect(layers.every((l) => l.illustrative)).toBe(true);
		const line = layers.find((l) => l.kind === 'lines');
		expect(line?.kind === 'lines' && line.lines[0].status).toBe('inferred');
	});

	it('avoids verdict wording in code and copy', () => {
		const sources = import.meta.glob(['./*.ts', './*.svelte', '!./*.test.ts'], {
			query: '?raw',
			import: 'default',
			eager: true
		}) as Record<string, string>;
		expect(Object.keys(sources).length).toBeGreaterThan(5);
		const banned = new RegExp(['recom' + 'mended', 'best ' + 'partner'].join('|'), 'i');
		for (const [file, text] of Object.entries(sources)) expect(text, file).not.toMatch(banned);
	});

	it('complementary table has the agreed pairs, rationale and owner', () => {
		for (const [a, b] of [
			['food_poverty', 'debt_advice'],
			['homelessness', 'mental_health'],
			['older_people', 'transport'],
			['children_youth', 'family_support'],
			['employment', 'skills'],
			['refugees', 'legal_advice']
		] as const)
			expect(complementaryPair(b, a)).toBeDefined();
		for (const p of COMPLEMENTARY_ACTIVITIES) {
			expect(p.owner).toBe('TBC');
			expect(p.rationale.length).toBeGreaterThan(10);
		}
	});
});
