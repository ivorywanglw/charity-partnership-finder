/**
 * Turns a one-line question into Place filters. Deterministic keyword matching, always used.
 * The optional model route returns the same `PlaceFilters` shape and is checked with
 * `validateFilters`, so both paths produce values from the same vocabulary: real indicator ids
 * from the registry and real point kinds (asset types, charities, services).
 */
import { LONDON_BOROUGHS } from '../../boroughs.js';
import {
	ASSET_TYPES,
	BOROUGH_ALIASES,
	INDICATORS,
	LONDON_POSTCODE_AREAS,
	MODE_IDS,
	MODE_KEYWORDS,
	MODE_LABELS,
	PARAM_KEYS,
	RADIUS_MAX_KM,
	RADIUS_MIN_KM,
	SUBREGIONS,
	type ModeId
} from './vocabulary.js';

export type PlaceFilters = {
	mode: ModeId | null;
	/** Registry indicator id, one of INDICATORS. */
	indicator: string | null;
	/** Point kinds from ASSET_TYPES (real asset types, `charity`, `service`), in the order mentioned. */
	assetTypes: string[];
	radiusKm: number | null;
	/** ONS borough code (E09…). */
	borough: string | null;
	/** Postcode district (outward code only, e.g. "E1"). Never a full postcode. */
	near: string | null;
};

/** A second indicator or borough the question mentioned. Only one of each can be applied. */
export type Alternative = { key: 'indicator' | 'borough'; value: string; label: string };

export type ParseResult = {
	filters: PlaceFilters;
	alternatives: Alternative[];
	notes: string[];
};

export type ChipKey = 'mode' | 'indicator' | 'radiusKm' | 'borough' | 'near' | `asset:${string}`;
export type Chip = { key: ChipKey; label: string };

export const EMPTY_FILTERS: PlaceFilters = {
	mode: null,
	indicator: null,
	assetTypes: [],
	radiusKm: null,
	borough: null,
	near: null
};

type Kind = 'mode' | 'indicator' | 'asset' | 'borough' | 'subregion';
type Entry = { keyword: string; kind: Kind; value: string; pattern: RegExp };
type Match = { start: number; end: number; kind: Kind; value: string; keyword: string };

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const ENTRIES: Entry[] = [
	...MODE_KEYWORDS.flatMap((m) => m.keywords.map((k) => ({ keyword: k, kind: 'mode' as const, value: m.id }))),
	...INDICATORS.flatMap((i) => i.keywords.map((k) => ({ keyword: k, kind: 'indicator' as const, value: i.id }))),
	...ASSET_TYPES.flatMap((a) => a.keywords.map((k) => ({ keyword: k, kind: 'asset' as const, value: a.id }))),
	...BOROUGH_ALIASES.flatMap((b) => b.keywords.map((k) => ({ keyword: k, kind: 'borough' as const, value: b.code }))),
	...SUBREGIONS.map((k) => ({ keyword: k, kind: 'subregion' as const, value: k }))
]
	.map((e) => ({ ...e, pattern: new RegExp(`(?<![a-z0-9])${escape(e.keyword)}(?![a-z0-9])`, 'g') }))
	// Longest phrases claim their words first, so "fuel poverty" beats "poverty", "care homes" beats "care".
	.sort((a, b) => b.keyword.length - a.keyword.length);

const AREAS = LONDON_POSTCODE_AREAS.join('|');
const POSTCODE_IN_TEXT = new RegExp(`(?<![a-z0-9])((?:${AREAS})\\d[a-z\\d]?)(?:\\s?\\d[a-z]{2})?(?![a-z0-9])`, 'i');
const POSTCODE_EXACT = new RegExp(`^((?:${AREAS})\\d[A-Z\\d]?)(?:\\s?\\d[A-Z]{2})?$`);

const UNITS_KM: Record<string, number> = {
	km: 1,
	kms: 1,
	kilometre: 1,
	kilometres: 1,
	kilometer: 1,
	kilometers: 1,
	mi: 1.609344,
	mile: 1.609344,
	miles: 1.609344,
	m: 0.001,
	metre: 0.001,
	metres: 0.001,
	meter: 0.001,
	meters: 0.001
};
const RADIUS_DIGITS =
	/(?<![a-z0-9.])(\d+(?:\.\d+)?)\s?(km|kms|kilometres|kilometre|kilometers|kilometer|miles|mile|mi|metres|metre|meters|meter|m)(?![a-z0-9])/;
const WORD_NUMBERS: Record<string, number> = { 'half a': 0.5, a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, ten: 10 };
const RADIUS_WORDS =
	/(?<![a-z])(half a|a|an|one|two|three|four|five|ten)\s(km|kilometres|kilometre|kilometers|kilometer|miles|mile)(?![a-z])/;

/** Words just before an indicator that mark it as the one the question is about ("high deprivation"). */
const QUALIFIER = /(?:^|[^a-z])(high|higher|highest|low|lower|lowest|most|many|more|lots of|levels? of|rates? of|share of|proportion of|numbers? of)\s*$/;

export function normalise(text: string): string {
	return text
		.toLowerCase()
		.replace(/[‘’]/g, "'")
		.replace(/&/g, ' and ')
		.replace(/\s+/g, ' ')
		.trim();
}

function findMatches(text: string): Match[] {
	const taken: Match[] = [];
	for (const entry of ENTRIES) {
		entry.pattern.lastIndex = 0;
		for (const m of text.matchAll(entry.pattern)) {
			const start = m.index ?? 0;
			const end = start + m[0].length;
			if (taken.some((t) => start < t.end && end > t.start)) continue;
			taken.push({ start, end, kind: entry.kind, value: entry.value, keyword: entry.keyword });
		}
	}
	return taken.sort((a, b) => a.start - b.start);
}

const roundKm = (km: number) => Math.round(km * 10) / 10;

function findRadius(text: string): { km: number } | { note: string } | null {
	let km: number | null = null;
	let said = '';
	const digits = text.match(RADIUS_DIGITS);
	if (digits) {
		km = Number(digits[1]) * UNITS_KM[digits[2]];
		said = digits[0];
	} else {
		const words = text.match(RADIUS_WORDS);
		if (words) {
			km = WORD_NUMBERS[words[1]] * UNITS_KM[words[2]];
			said = words[0];
		}
	}
	if (km === null) return null;
	const rounded = roundKm(km);
	if (rounded < RADIUS_MIN_KM || rounded > RADIUS_MAX_KM) {
		return { note: `"${said}" is outside the ${RADIUS_MIN_KM}–${RADIUS_MAX_KM} km range, so no radius was set.` };
	}
	return { km: rounded };
}

/** First London postcode district in the text, reduced to its outward code ("E1 6AN" → "E1"). */
export function findPostcodeDistrict(text: string): string | null {
	const m = text.match(POSTCODE_IN_TEXT);
	return m ? m[1].toUpperCase() : null;
}

export const indicatorLabel = (id: string) => INDICATORS.find((i) => i.id === id)?.label ?? id;
export const assetLabel = (id: string) => ASSET_TYPES.find((a) => a.id === id)?.label ?? id;
export const boroughName = (code: string) => LONDON_BOROUGHS.find((b) => b.code === code)?.name ?? code;

/** Keyword parser. Pure and deterministic: the same text always gives the same filters. */
export function parseQuery(input: string): ParseResult {
	const text = normalise(input);
	const notes: string[] = [];
	const alternatives: Alternative[] = [];
	const matches = findMatches(text);
	const of = (kind: Kind) => matches.filter((m) => m.kind === kind);

	// Indicator: prefer one qualified by "high", "levels of" and similar; otherwise the first mentioned.
	const indicatorMatches = of('indicator');
	const qualified = indicatorMatches.find((m) => QUALIFIER.test(text.slice(Math.max(0, m.start - 30), m.start)));
	const indicator = (qualified ?? indicatorMatches[0])?.value ?? null;
	for (const id of new Set(indicatorMatches.map((m) => m.value))) {
		if (id !== indicator) alternatives.push({ key: 'indicator', value: id, label: indicatorLabel(id) });
	}

	const boroughCodes = [...new Set(of('borough').map((m) => m.value))];
	const borough = boroughCodes[0] ?? null;
	for (const code of boroughCodes.slice(1)) {
		alternatives.push({ key: 'borough', value: code, label: boroughName(code) });
	}

	const assetTypes = [...new Set(of('asset').map((m) => m.value))];
	const near = findPostcodeDistrict(text);

	const radius = findRadius(text);
	let radiusKm: number | null = null;
	if (radius && 'km' in radius) radiusKm = radius.km;
	else if (radius) notes.push(radius.note);

	for (const m of of('subregion')) {
		const name = m.value.replace(/\b\w/g, (c) => c.toUpperCase());
		notes.push(`"${name}" covers several boroughs, so it was not turned into a filter. Name a borough or postcode district to narrow it.`);
	}

	const asked = new Set(of('mode').map((m) => m.value));
	let mode: ModeId | null = MODE_KEYWORDS.find((m) => asked.has(m.id))?.id ?? null;
	if (!mode) {
		if (near || radiusKm !== null || assetTypes.length) mode = 'around';
		else if (indicator) mode = 'needs';
	}

	return { filters: { mode, indicator, assetTypes, radiusKm, borough, near }, alternatives, notes };
}

/** Swap in an alternative indicator or borough; the replaced value becomes an alternative. */
export function useAlternative(result: ParseResult, alt: Alternative): ParseResult {
	const current = result.filters[alt.key];
	const rest = result.alternatives.filter((a) => !(a.key === alt.key && a.value === alt.value));
	if (current) {
		rest.push({
			key: alt.key,
			value: current,
			label: alt.key === 'indicator' ? indicatorLabel(current) : boroughName(current)
		});
	}
	const filters =
		alt.key === 'indicator' ? { ...result.filters, indicator: alt.value } : { ...result.filters, borough: alt.value };
	return { ...result, filters, alternatives: rest };
}

export function isEmpty(f: PlaceFilters): boolean {
	return !f.mode && !f.indicator && !f.assetTypes.length && f.radiusKm === null && !f.borough && !f.near;
}

/** One removable chip per filter, in a stable order. */
export function chipsFor(f: PlaceFilters, modeLabel: (id: ModeId) => string = (id) => MODE_LABELS[id]): Chip[] {
	const chips: Chip[] = [];
	if (f.mode) chips.push({ key: 'mode', label: `Mode: ${modeLabel(f.mode)}` });
	if (f.indicator) chips.push({ key: 'indicator', label: `Indicator: ${indicatorLabel(f.indicator)}` });
	for (const id of f.assetTypes) chips.push({ key: `asset:${id}`, label: `Show: ${assetLabel(id)}` });
	if (f.near) chips.push({ key: 'near', label: `Near ${f.near} (postcode district)` });
	if (f.radiusKm !== null) chips.push({ key: 'radiusKm', label: `Within ${f.radiusKm} km` });
	if (f.borough) chips.push({ key: 'borough', label: `Borough: ${boroughName(f.borough)}` });
	return chips;
}

export function removeChip(f: PlaceFilters, key: ChipKey): PlaceFilters {
	if (key.startsWith('asset:')) {
		const id = key.slice('asset:'.length);
		return { ...f, assetTypes: f.assetTypes.filter((a) => a !== id) };
	}
	switch (key) {
		case 'mode':
			return { ...f, mode: null };
		case 'indicator':
			return { ...f, indicator: null };
		case 'radiusKm':
			return { ...f, radiusKm: null };
		case 'borough':
			return { ...f, borough: null };
		case 'near':
			return { ...f, near: null };
	}
	return f;
}

/**
 * URL parameters for `place.setParam`. Every Ask key is present: `null` clears a key the
 * question did not set, so applying a new question never mixes with the previous one.
 */
export function toParams(f: PlaceFilters): Record<string, string | null> {
	return {
		[PARAM_KEYS.indicator]: f.indicator,
		[PARAM_KEYS.assetTypes]: f.assetTypes.length ? f.assetTypes.join(',') : null,
		[PARAM_KEYS.radiusKm]: f.radiusKm === null ? null : String(f.radiusKm),
		[PARAM_KEYS.borough]: f.borough,
		[PARAM_KEYS.near]: f.near
	};
}

export type Validated = { ok: true; filters: PlaceFilters } | { ok: false; error: string };

/**
 * Strict check of untrusted filters (the model's reply). Any value outside the vocabulary
 * rejects the whole reply, so the caller falls back to the keyword parser. Unknown keys are ignored.
 */
export function validateFilters(raw: unknown): Validated {
	if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { ok: false, error: 'Not an object' };
	const o = raw as Record<string, unknown>;
	const absent = (v: unknown) => v === undefined || v === null || v === '';

	let mode: ModeId | null = null;
	if (!absent(o.mode)) {
		if (typeof o.mode !== 'string' || !(MODE_IDS as readonly string[]).includes(o.mode)) {
			return { ok: false, error: 'Unknown mode' };
		}
		mode = o.mode as ModeId;
	}

	let indicator: string | null = null;
	if (!absent(o.indicator)) {
		if (typeof o.indicator !== 'string' || !INDICATORS.some((i) => i.id === o.indicator)) {
			return { ok: false, error: 'Unknown indicator' };
		}
		indicator = o.indicator;
	}

	let assetTypes: string[] = [];
	if (!absent(o.assetTypes)) {
		if (!Array.isArray(o.assetTypes) || o.assetTypes.length > ASSET_TYPES.length) {
			return { ok: false, error: 'assetTypes must be a short list' };
		}
		for (const a of o.assetTypes) {
			if (typeof a !== 'string' || !ASSET_TYPES.some((t) => t.id === a)) {
				return { ok: false, error: 'Unknown asset type' };
			}
		}
		assetTypes = [...new Set(o.assetTypes as string[])];
	}

	let radiusKm: number | null = null;
	if (!absent(o.radiusKm)) {
		if (typeof o.radiusKm !== 'number' || !Number.isFinite(o.radiusKm)) {
			return { ok: false, error: 'radiusKm must be a number' };
		}
		const r = roundKm(o.radiusKm);
		if (r < RADIUS_MIN_KM || r > RADIUS_MAX_KM) return { ok: false, error: 'radiusKm out of range' };
		radiusKm = r;
	}

	let borough: string | null = null;
	if (!absent(o.borough)) {
		if (typeof o.borough !== 'string') return { ok: false, error: 'borough must be a string' };
		const wanted = normalise(o.borough);
		const hit = LONDON_BOROUGHS.find((b) => b.code.toLowerCase() === wanted || normalise(b.name) === wanted);
		if (!hit) return { ok: false, error: 'Unknown borough' };
		borough = hit.code;
	}

	let near: string | null = null;
	if (!absent(o.near)) {
		if (typeof o.near !== 'string') return { ok: false, error: 'near must be a string' };
		const m = o.near.trim().toUpperCase().match(POSTCODE_EXACT);
		if (!m) return { ok: false, error: 'near must be a London postcode district' };
		near = m[1];
	}

	return { ok: true, filters: { mode, indicator, assetTypes, radiusKm, borough, near } };
}

/** Pull the JSON object out of a model reply (tolerates code fences or a stray sentence). */
export function extractJson(reply: string): unknown {
	const start = reply.indexOf('{');
	const end = reply.lastIndexOf('}');
	if (start < 0 || end <= start) throw new Error('No JSON object in reply');
	return JSON.parse(reply.slice(start, end + 1));
}

/** System prompt for the optional model route. Lists every allowed value. */
export function modelPrompt(): string {
	const list = (items: { id: string; label: string }[]) => items.map((i) => `  - ${i.id}: ${i.label}`).join('\n');
	return [
		'You translate a question about places in London into search filters for a charity mapping tool.',
		'Reply with ONLY one JSON object and nothing else, with exactly these keys:',
		'{"mode": string|null, "indicator": string|null, "assetTypes": string[], "radiusKm": number|null, "borough": string|null, "near": string|null}',
		'Rules:',
		'- Use null (or [] for assetTypes) for anything the question does not ask for. Do not guess.',
		'- Use only the ids listed below. Pick at most one indicator and one borough.',
		'- radiusKm only when the question states a distance; convert miles to km (1 mile = 1.609 km).',
		'- near is a London postcode district (outward code only, e.g. "E1", "SE15"). Never a full postcode.',
		'- borough is an ONS code from the list.',
		'- Never add numbers, statistics, scores or rankings.',
		'mode:',
		list(MODE_IDS.map((id) => ({ id, label: MODE_LABELS[id] }))),
		'indicator:',
		list(INDICATORS),
		'assetTypes:',
		list(ASSET_TYPES),
		'borough:',
		list(LONDON_BOROUGHS.map((b) => ({ id: b.code, label: b.name })))
	].join('\n');
}
