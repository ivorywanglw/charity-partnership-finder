import { describe, expect, it } from 'vitest';
import {
	chipsFor,
	EMPTY_FILTERS,
	extractJson,
	isEmpty,
	modelPrompt,
	parseQuery,
	removeChip,
	toParams,
	useAlternative,
	validateFilters
} from './parse.js';

describe('parseQuery', () => {
	it('reads the placeholder example', () => {
		const r = parseQuery("older people's services near E1 with high deprivation");
		expect(r.filters).toEqual({
			mode: 'around',
			indicator: 'imd_2025',
			assetTypes: ['service'],
			radiusKm: null,
			borough: null,
			near: 'E1'
		});
		expect(r.alternatives).toEqual([{ key: 'indicator', value: 'age_65_plus', label: 'Aged 65 and over' }]);
	});

	it('is deterministic', () => {
		const q = 'libraries and community centres within 2 miles of SE15 in Southwark';
		expect(parseQuery(q)).toEqual(parseQuery(q));
	});

	it('takes the first indicator when none is qualified', () => {
		const r = parseQuery('unpaid carers and disability in Hackney');
		expect(r.filters.indicator).toBe('unpaid_care');
		expect(r.filters.borough).toBe('E09000012');
		expect(r.filters.mode).toBe('needs');
		expect(r.alternatives.map((a) => a.value)).toEqual(['disability']);
	});

	it('prefers the longest phrase', () => {
		expect(parseQuery('fuel poverty').filters.indicator).toBe('fuel_poverty');
		expect(parseQuery('care homes near N1').filters.assetTypes).toEqual(['care_service']);
		expect(parseQuery('support services').filters.assetTypes).toEqual(['service']);
	});

	it('reads radius in km, miles, metres and words', () => {
		expect(parseQuery('within 2 km').filters.radiusKm).toBe(2);
		expect(parseQuery('within 2km').filters.radiusKm).toBe(2);
		expect(parseQuery('within 1 mile').filters.radiusKm).toBe(1.6);
		expect(parseQuery('within 800m').filters.radiusKm).toBe(0.8);
		expect(parseQuery('within half a mile').filters.radiusKm).toBe(0.8);
		expect(parseQuery('within 10 minutes').filters.radiusKm).toBeNull();
	});

	it('notes an out-of-range radius instead of setting it', () => {
		const r = parseQuery('within 300 miles');
		expect(r.filters.radiusKm).toBeNull();
		expect(r.notes[0]).toMatch(/outside/);
	});

	it('reduces a full postcode to its district', () => {
		expect(parseQuery('schools near e1 6an').filters.near).toBe('E1');
		expect(parseQuery('GPs near SW1A 1AA').filters.near).toBe('SW1A');
		expect(parseQuery('near NW10').filters.near).toBe('NW10');
	});

	it('ignores codes that are not London postcode districts', () => {
		expect(parseQuery('Census table TS007').filters.near).toBeNull();
		expect(parseQuery('aged 65+ in M25').filters.near).toBeNull();
	});

	it('matches borough names and short forms', () => {
		expect(parseQuery('libraries in Tower Hamlets').filters.borough).toBe('E09000030');
		expect(parseQuery('Hammersmith & Fulham').filters.borough).toBe('E09000013');
		expect(parseQuery('schools in Kingston').filters.borough).toBe('E09000021');
		expect(parseQuery('Brentford schools').filters.borough).toBeNull();
	});

	it('keeps extra boroughs as alternatives', () => {
		const r = parseQuery('Camden or Islington');
		expect(r.filters.borough).toBe('E09000007');
		expect(r.alternatives).toEqual([{ key: 'borough', value: 'E09000019', label: 'Islington' }]);
	});

	it('notes sub-regions without turning them into filters', () => {
		const r = parseQuery('small charities in East London working on loneliness among older people');
		expect(r.filters.borough).toBeNull();
		expect(r.filters.assetTypes).toEqual(['charity']);
		expect(r.filters.indicator).toBe('age_65_plus');
		expect(r.notes.some((n) => n.includes('East London'))).toBe(true);
	});

	it('picks a mode from explicit words first', () => {
		expect(parseQuery('where should we expand for older people').filters.mode).toBe('expansion');
		expect(parseQuery('compare provision for homelessness').filters.mode).toBe('needs');
		expect(parseQuery('libraries in Camden').filters.mode).toBe('around');
		expect(parseQuery('deprivation').filters.mode).toBe('needs');
	});

	it('returns empty filters for unrelated text', () => {
		const r = parseQuery('hello there');
		expect(isEmpty(r.filters)).toBe(true);
	});
});

describe('chips', () => {
	it('lists one chip per filter and removes them one at a time', () => {
		const { filters } = parseQuery('libraries and schools within 1 km of N1 in Islington with high unemployment');
		const chips = chipsFor(filters);
		expect(chips.map((c) => c.key)).toEqual([
			'mode',
			'indicator',
			'asset:library',
			'asset:school',
			'near',
			'radiusKm',
			'borough'
		]);
		let f = filters;
		for (const c of chips) f = removeChip(f, c.key);
		expect(isEmpty(f)).toBe(true);
	});

	it('swaps an alternative and keeps the old value as an alternative', () => {
		const r = parseQuery("older people's services near E1 with high deprivation");
		const swapped = useAlternative(r, r.alternatives[0]);
		expect(swapped.filters.indicator).toBe('age_65_plus');
		expect(swapped.alternatives).toEqual([
			{ key: 'indicator', value: 'imd_2025', label: 'Index of Multiple Deprivation 2025 (composite)' }
		]);
	});
});

describe('toParams', () => {
	it('sets every Ask key and clears the ones not asked for', () => {
		const { filters } = parseQuery('libraries and schools within 1 mile of E1');
		expect(toParams(filters)).toEqual({
			indicator: null,
			assets: 'library,school',
			radius: '1.6',
			borough: null,
			near: 'E1'
		});
	});
});

describe('validateFilters', () => {
	it('accepts a well-formed reply and normalises names and postcodes', () => {
		const v = validateFilters({
			mode: 'around',
			indicator: 'age_65_plus',
			assetTypes: ['service', 'service', 'library'],
			radiusKm: 1.609,
			borough: 'Tower Hamlets',
			near: 'e1 6an',
			extra: 'ignored'
		});
		expect(v).toEqual({
			ok: true,
			filters: {
				mode: 'around',
				indicator: 'age_65_plus',
				assetTypes: ['service', 'library'],
				radiusKm: 1.6,
				borough: 'E09000030',
				near: 'E1'
			}
		});
	});

	it('treats missing keys as empty', () => {
		expect(validateFilters({})).toEqual({ ok: true, filters: EMPTY_FILTERS });
	});

	it.each([
		['not an object', 'nope'],
		['an array', []],
		['unknown mode', { mode: 'ranking' }],
		['unknown indicator', { indicator: 'unmet_need_score' }],
		['unknown asset type', { assetTypes: ['pubs'] }],
		['assetTypes not a list', { assetTypes: 'library' }],
		['radius as text', { radiusKm: '2' }],
		['radius out of range', { radiusKm: 400 }],
		['unknown borough', { borough: 'Manchester' }],
		['postcode outside London', { near: 'M1' }]
	])('rejects %s', (_, raw) => {
		expect(validateFilters(raw).ok).toBe(false);
	});
});

describe('extractJson', () => {
	it('reads JSON inside code fences', () => {
		expect(extractJson('```json\n{"mode":"needs"}\n```')).toEqual({ mode: 'needs' });
	});

	it('throws when there is no object', () => {
		expect(() => extractJson('Sorry, I cannot help')).toThrow();
	});
});

describe('modelPrompt', () => {
	it('lists the allowed ids', () => {
		const p = modelPrompt();
		expect(p).toContain('age_65_plus');
		expect(p).toContain('E09000030: Tower Hamlets');
		expect(p).toContain('ONLY one JSON object');
	});
});
