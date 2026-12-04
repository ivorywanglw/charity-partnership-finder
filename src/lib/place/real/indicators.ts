/**
 * Real London need indicators, read from static JSON in /place/data/indicators/ (written by
 * scripts/place/export_indicators.py from the staged Census 2021, IMD 2025, DESNZ, DWP and
 * MHCLG files). Browser- and SSR-safe: nothing is fetched at import time, and every function
 * takes an optional `fetchFn` (pass SvelteKit's `fetch` in a load function).
 *
 * Each indicator is published at its native resolution. A `borough` level, when present, is
 * either the publisher's own local-authority figure (`published` / `official_summary`) or a
 * summary recomputed here from numerators and denominators (`derived`), never an average of
 * rates. Missing and suppressed values are `null`, never 0: use `areaStatus` to tell them apart.
 */
import type { AreaLevel, EvidenceType, Provenance } from '../types.js';

export const INDICATORS_BASE = '/place/data/indicators';

export type IndicatorValueType =
	| 'proportion'
	| 'rate_per_1000'
	| 'count'
	| 'score'
	| 'rank'
	| 'decile'
	| 'average_rank';

/**
 * How a level's figures were produced:
 * - `published`: as published by the source at this geography;
 * - `official_summary`: the source's own local-authority summary of a finer measure (IMD File 10);
 * - `derived`: recomputed for this tool as sum of numerators / sum of denominators.
 */
export type IndicatorLevelBasis = 'published' | 'official_summary' | 'derived';

export type IndicatorLevelInfo = {
	level: AreaLevel;
	basis: IndicatorLevelBasis;
	/** File name under INDICATORS_BASE. */
	file: string;
	/** Provenance `source_id` for this level. */
	source_id: string;
	area_count: number;
	area_vintage: string;
	/** How this level was produced, when it is not simply the native publication. */
	method?: string;
	/** Overrides the source's resolution text for this level. */
	resolution?: string;
	derived_from?: AreaLevel;
	/** Id in the staged pipeline files, for audit. */
	staged_id?: string;
	/** Level-specific label and unit (an official summary can be a different measure). */
	label?: string;
	unit?: string;
};

export type IndicatorMeta = {
	id: string;
	label: string;
	unit: string;
	value_type: IndicatorValueType;
	/** When set, value = numerator / denominator × multiplier (within rounding). */
	multiplier: number | null;
	native_resolution: AreaLevel;
	evidence_type: EvidenceType;
	/** Finer evidence label, e.g. that a survey estimate is a Census count. */
	evidence_detail?: string;
	/** null means neutral context (e.g. age shares). For ranks and deciles 1 = most deprived. */
	higher_is_worse: boolean | null;
	theme: string;
	/** In the short default picker list. */
	featured: boolean;
	period: string;
	period_note?: string;
	period_start?: string;
	period_end?: string;
	source_id: string;
	numerator_label?: string;
	denominator_label?: string;
	caveats?: string;
	related: string[];
	/** Native level first. */
	levels: IndicatorLevelInfo[];
};

export type IndicatorTheme = { id: string; label: string };

export type IndicatorValue = {
	numerator: number | null;
	denominator: number | null;
	value: number | null;
};

export type IndicatorDataMeta = {
	indicator: IndicatorMeta;
	level: AreaLevel;
	basis: IndicatorLevelBasis;
	derived: boolean;
	/** Label and unit for this level (differs from the indicator's for an official summary). */
	label: string;
	unit: string;
	method?: string;
	/** Provenance for this level: the source, with resolution and method for this level. */
	provenance: Provenance;
	/** Area codes whose value the source suppressed (disclosure control). */
	suppressed: string[];
	/** Raw source marker or note per area code, e.g. "[x]", "[low]", "num_approx". */
	flags: Record<string, string>;
	flag_meanings: Record<string, string>;
};

export type IndicatorData = {
	/** Area code -> value; null when the source gives nothing for a listed area. */
	values: Record<string, IndicatorValue | null>;
	meta: IndicatorDataMeta;
};

/**
 * - `available`: a value is present (it may be 0);
 * - `suppressed`: withheld by the source for disclosure control;
 * - `missing`: listed by the source without a value (e.g. "[x]" not available);
 * - `absent`: the source publishes nothing for this area.
 */
export type AreaValueStatus = 'available' | 'suppressed' | 'missing' | 'absent';

export type AreaInfo = { name: string; borough_code: string };

export type MainLanguageCategory = {
	code: string;
	label: string;
	group: string;
	/** A group subtotal: never add it to its own sub-categories. */
	is_group_subtotal: boolean;
};

export type MainLanguageDetail = {
	id: string;
	label: string;
	period: string;
	categories: MainLanguageCategory[];
	/** Borough code -> category code -> value (share of residents aged 3+). */
	values: Record<string, Record<string, IndicatorValue>>;
	provenance: Provenance;
	note?: string;
};

// ---- raw file shapes ---------------------------------------------------------------------------

type Triple = [number | null, number | null, number | null];

type RegistryFile = {
	version: number;
	themes: IndicatorTheme[];
	indicators: IndicatorMeta[];
	language_detail: {
		id: string;
		label: string;
		unit: string;
		level: 'borough';
		file: string;
		source_id: string;
		period: string;
		denominator_label?: string;
		note?: string;
	};
};

type LevelFile = {
	id: string;
	level: AreaLevel;
	basis: IndicatorLevelBasis;
	values: Record<string, Triple | null>;
	suppressed: string[];
	flags: Record<string, string>;
	flag_meanings: Record<string, string>;
};

type AreasFile = { level: AreaLevel; rows: Record<string, [string, string]> };

type LanguageFile = {
	categories: { rows: [string, string, string, boolean][] };
	denominators: Record<string, number | null>;
	numerators: Record<string, (number | null)[]>;
};

// ---- fetching with an in-memory promise cache ---------------------------------------------------

const cache = new Map<string, Promise<unknown>>();

function load<T>(file: string, fetchFn: typeof fetch): Promise<T> {
	const url = `${INDICATORS_BASE}/${file}`;
	const hit = cache.get(url);
	if (hit) return hit as Promise<T>;
	const promise = (async () => {
		const res = await fetchFn(url);
		if (!res.ok) throw new Error(`Could not load ${url} (HTTP ${res.status})`);
		return (await res.json()) as T;
	})();
	cache.set(url, promise);
	// A failed load is not cached, so a later call can retry.
	promise.catch(() => {
		if (cache.get(url) === promise) cache.delete(url);
	});
	return promise;
}

/** Forget every loaded file (tests, or after a data refresh). */
export function clearIndicatorCache(): void {
	cache.clear();
}

const registry = (fetchFn: typeof fetch) => load<RegistryFile>('registry.json', fetchFn);

// ---- public API --------------------------------------------------------------------------------

/** Every indicator, sorted by id. */
export async function listIndicators(fetchFn: typeof fetch = fetch): Promise<IndicatorMeta[]> {
	return (await registry(fetchFn)).indicators;
}

/** Themes for grouping indicators in a picker, in display order. */
export async function listThemes(fetchFn: typeof fetch = fetch): Promise<IndicatorTheme[]> {
	return (await registry(fetchFn)).themes;
}

/** One indicator's metadata, or null for an unknown id. */
export async function getIndicatorMeta(id: string, fetchFn: typeof fetch = fetch): Promise<IndicatorMeta | null> {
	return (await registry(fetchFn)).indicators.find((i) => i.id === id) ?? null;
}

/** Levels the indicator is published at, native first. Empty for an unknown id. */
export async function availableLevels(id: string, fetchFn: typeof fetch = fetch): Promise<AreaLevel[]> {
	const meta = await getIndicatorMeta(id, fetchFn);
	return meta ? meta.levels.map((l) => l.level) : [];
}

/** Every source used by the indicators. */
export async function provenance(fetchFn: typeof fetch = fetch): Promise<Provenance[]> {
	return load<Provenance[]>('provenance.json', fetchFn);
}

/**
 * Values for one indicator at one level. Rejects for an unknown id, or a level the indicator is
 * not published at (check `availableLevels` first).
 */
export async function getIndicator(
	id: string,
	level: AreaLevel,
	fetchFn: typeof fetch = fetch
): Promise<IndicatorData> {
	const meta = await getIndicatorMeta(id, fetchFn);
	if (!meta) throw new Error(`Unknown indicator "${id}"`);
	const info = meta.levels.find((l) => l.level === level);
	if (!info) {
		const levels = meta.levels.map((l) => l.level).join(', ');
		throw new Error(`Indicator "${id}" is not published at ${level} level (available: ${levels})`);
	}
	const [file, sources] = await Promise.all([load<LevelFile>(info.file, fetchFn), provenance(fetchFn)]);
	const base = sources.find((p) => p.source_id === info.source_id);
	if (!base) throw new Error(`No provenance for source "${info.source_id}"`);

	const values: Record<string, IndicatorValue | null> = {};
	for (const [code, t] of Object.entries(file.values)) values[code] = decode(t);

	return {
		values,
		meta: {
			indicator: meta,
			level,
			basis: info.basis,
			derived: info.basis === 'derived',
			label: info.label ?? meta.label,
			unit: info.unit ?? meta.unit,
			method: info.method,
			provenance: levelProvenance(base, meta, info),
			suppressed: file.suppressed,
			flags: file.flags,
			flag_meanings: file.flag_meanings
		}
	};
}

/** Distinguish a real value (including 0) from suppressed, missing and unpublished areas. */
export function areaStatus(data: IndicatorData, code: string): AreaValueStatus {
	if (!(code in data.values)) return 'absent';
	if (data.meta.suppressed.includes(code)) return 'suppressed';
	return data.values[code]?.value != null ? 'available' : 'missing';
}

/** Area names and parent borough codes for a level (areas that appear in any indicator). */
export async function listAreas(level: AreaLevel, fetchFn: typeof fetch = fetch): Promise<Record<string, AreaInfo>> {
	const file = await load<AreasFile>(`areas.${level}.json`, fetchFn);
	const out: Record<string, AreaInfo> = {};
	for (const [code, [name, borough_code]] of Object.entries(file.rows)) out[code] = { name, borough_code };
	return out;
}

/** Census 2021 TS024 main language (detailed), share of residents aged 3+ per borough. */
export async function getMainLanguageDetail(fetchFn: typeof fetch = fetch): Promise<MainLanguageDetail> {
	const reg = await registry(fetchFn);
	const info = reg.language_detail;
	const [file, sources] = await Promise.all([load<LanguageFile>(info.file, fetchFn), provenance(fetchFn)]);
	const base = sources.find((p) => p.source_id === info.source_id);
	if (!base) throw new Error(`No provenance for source "${info.source_id}"`);
	const categories = file.categories.rows.map(([code, label, group, is_group_subtotal]) => ({
		code,
		label,
		group,
		is_group_subtotal
	}));
	const values: Record<string, Record<string, IndicatorValue>> = {};
	for (const [area, counts] of Object.entries(file.numerators)) {
		const denominator = file.denominators[area] ?? null;
		const row: Record<string, IndicatorValue> = {};
		categories.forEach((c, i) => {
			const numerator = counts[i] ?? null;
			row[c.code] = {
				numerator,
				denominator,
				value: numerator != null && denominator ? numerator / denominator : null
			};
		});
		values[area] = row;
	}
	return {
		id: info.id,
		label: info.label,
		period: info.period,
		categories,
		values,
		provenance: { ...base, resolution: 'borough' },
		note: info.note
	};
}

// ---- helpers -----------------------------------------------------------------------------------

function decode(t: Triple | null): IndicatorValue | null {
	if (!t) return null;
	return { numerator: t[0] ?? null, denominator: t[1] ?? null, value: t[2] ?? null };
}

function levelProvenance(base: Provenance, meta: IndicatorMeta, info: IndicatorLevelInfo): Provenance {
	const method = info.method ? (base.method ? `${info.method} Source: ${base.method}` : info.method) : base.method;
	return {
		...base,
		evidence_type: meta.evidence_type,
		period: base.period ?? meta.period,
		resolution: info.resolution ?? info.area_vintage,
		...(method ? { method } : {})
	};
}
