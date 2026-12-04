import { describe, expect, it } from 'vitest';
import { ASSET_TYPES as REAL_ASSET_TYPES } from '../../real/assets.js';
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
import { ASSET_TYPES, BOROUGH_ALIASES, INDICATORS, MODE_KEYWORDS, SUBREGIONS } from './vocabulary.js';

describe('parseQuery', () => {
	it('reads the placeholder example', () => {
		const r = parseQuery("older people's services near E1 with high deprivation");
		expect(r.filters).toEqual({
			mode: 'around',
			indicator: 'imd25_imd_score',
			assetTypes: ['service'],
			radiusKm: null,
			borough: null,
			near: 'E1'
		});
		expect(r.alternatives).toEqual([
			{ key: 'indicator', value: 'census21_age_65_plus', label: 'Residents aged 65 and over' }
		]);
	});

	it('is deterministic', () => {
		const q = 'libraries and community centres within 2 miles of SE15 in Southwark';
		expect(parseQuery(q)).toEqual(parseQuery(q));
	});

	it('takes the first indicator when none is qualified', () => {
		const r = parseQuery('unpaid carers and disability in Hackney');
		expect(r.filters.indicator).toBe('census21_unpaid_care_20h_plus');
		expect(r.filters.borough).toBe('E09000012');
		expect(r.filters.mode).toBe('needs');
		expect(r.alternatives.map((a) => a.value)).toEqual(['census21_disabled_limited_a_lot']);
	});

	it('prefers the longest phrase', () => {
		expect(parseQuery('fuel poverty').filters.indicator).toBe('fp24_households_fuel_poor');
		expect(parseQuery('child poverty').filters.indicator).toBe('dwp_cilif_rel_bhc');
		expect(parseQuery('poverty').filters.indicator).toBe('imd25_income_score');
		expect(parseQuery('older people in poverty').filters.indicator).toBe('imd25_idaopi_score');
		expect(parseQuery('children and young people').filters.indicator).toBe('c21_age_0to17');
		expect(parseQuery('children in temporary accommodation').filters.indicator).toBe(
			'mhclg_ta_households_with_children'
		);
		expect(parseQuery('care homes near N1').filters.assetTypes).toEqual(['care_home']);
		expect(parseQuery('support services').filters.assetTypes).toEqual(['service']);
		expect(parseQuery('youth clubs').filters.assetTypes).toEqual(['youth_centre']);
	});

	it('maps need words to real registry indicator ids', () => {
		const cases: [string, string][] = [
			['elderly residents', 'census21_age_65_plus'],
			['over 75s', 'c21_age_75plus'],
			['under 5s', 'c21_age_0to4'],
			['young people', 'c21_age_16to24'],
			['bad health', 'census21_bad_health'],
			['social housing', 'census21_hh_social_rented'],
			['homelessness', 'mhclg_hl_owed_duty'],
			['temporary accommodation', 'mhclg_ta_households'],
			['unemployment', 'census21_unemployed'],
			['no qualifications', 'census21_no_qualifications'],
			['limited english', 'census21_cannot_speak_english_well'],
			['main language is not english', 'c21_mainlang_not_english'],
			['households without a car', 'census21_hh_no_car'],
			['crime', 'imd25_crime_score']
		];
		for (const [q, id] of cases) expect(parseQuery(q).filters.indicator, q).toBe(id);
	});

	it('maps place words to the real asset vocabulary', () => {
		const cases: [string, string][] = [
			['pharmacies', 'pharmacy'],
			['dentists', 'dentist'],
			['GP surgeries', 'gp_practice'],
			['hospitals', 'hospital_clinic'],
			['food banks', 'food_bank_social_support'],
			['parks', 'park_open_space'],
			['leisure centres', 'sports_facility'],
			['bus stops', 'transport_stop'],
			['mosques', 'place_of_worship'],
			['village halls', 'community_centre'],
			['charities', 'charity']
		];
		for (const [q, id] of cases) expect(parseQuery(q).filters.assetTypes, q).toEqual([id]);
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
		expect(r.filters.indicator).toBe('census21_age_65_plus');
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

describe('vocabulary', () => {
	it('uses only real asset types, plus charities and services', () => {
		const real = new Set<string>(REAL_ASSET_TYPES);
		for (const a of ASSET_TYPES) {
			expect(real.has(a.id) || a.id === 'charity' || a.id === 'service', a.id).toBe(true);
		}
		const covered = new Set(ASSET_TYPES.map((a) => a.id));
		for (const t of REAL_ASSET_TYPES) if (t !== 'other') expect(covered.has(t), t).toBe(true);
	});

	it('labels charities as registered addresses', () => {
		const label = ASSET_TYPES.find((a) => a.id === 'charity')?.label ?? '';
		expect(label.toLowerCase()).toContain('registered address, not a service location');
	});

	it('has unique ids and never maps one phrase to two values', () => {
		const ids = INDICATORS.map((i) => i.id);
		expect(new Set(ids).size).toBe(ids.length);
		const seen = new Map<string, string>();
		const lists = [
			...MODE_KEYWORDS.map((m) => ({ value: `mode:${m.id}`, keywords: m.keywords })),
			...INDICATORS.map((i) => ({ value: `indicator:${i.id}`, keywords: i.keywords })),
			...ASSET_TYPES.map((a) => ({ value: `asset:${a.id}`, keywords: a.keywords })),
			...BOROUGH_ALIASES.map((b) => ({ value: `borough:${b.code}`, keywords: b.keywords })),
			...SUBREGIONS.map((s) => ({ value: `subregion:${s}`, keywords: [s] }))
		];
		for (const { value, keywords } of lists) {
			for (const k of keywords) {
				expect(seen.get(k) ?? value, `"${k}"`).toBe(value);
				seen.set(k, value);
			}
		}
	});

	it('never offers ranks or deciles', () => {
		for (const i of INDICATORS) expect(i.id).not.toMatch(/_(rank|decile)(_|$)/);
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
		expect(chips[1].label).toBe('Indicator: Residents aged 16+ who are unemployed');
		let f = filters;
		for (const c of chips) f = removeChip(f, c.key);
		expect(isEmpty(f)).toBe(true);
	});

	it('swaps an alternative and keeps the old value as an alternative', () => {
		const r = parseQuery("older people's services near E1 with high deprivation");
		const swapped = useAlternative(r, r.alternatives[0]);
		expect(swapped.filters.indicator).toBe('census21_age_65_plus');
		expect(swapped.alternatives).toEqual([
			{ key: 'indicator', value: 'imd25_imd_score', label: 'IoD2025 Index of Multiple Deprivation: score' }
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

	it('writes registry ids and real asset types', () => {
		const { filters } = parseQuery('pharmacies near SE15 with high fuel poverty');
		expect(toParams(filters)).toMatchObject({ indicator: 'fp24_households_fuel_poor', assets: 'pharmacy' });
	});
});

describe('validateFilters', () => {
	it('accepts a well-formed reply and normalises names and postcodes', () => {
		const v = validateFilters({
			mode: 'around',
			indicator: 'census21_age_65_plus',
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
				indicator: 'census21_age_65_plus',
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
		['an old illustrative indicator id', { indicator: 'age_65_plus' }],
		['a rank indicator', { indicator: 'imd25_imd_rank' }],
		['unknown asset type', { assetTypes: ['pubs'] }],
		['an old illustrative asset type', { assetTypes: ['care_service'] }],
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
		expect(p).toContain('census21_age_65_plus: Residents aged 65 and over');
		expect(p).toContain('food_bank_social_support');
		expect(p).toContain('E09000030: Tower Hamlets');
		expect(p).toContain('ONLY one JSON object');
	});
});
