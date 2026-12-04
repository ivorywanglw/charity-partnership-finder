/**
 * Figures for "Explain this area", read from the real indicator exports (`real/indicators.ts`)
 * and London geography (`real/geo.ts`). Nothing here estimates or invents a value.
 *
 * For each indicator in EXPLAIN_INDICATORS:
 * - `area` is the selected area's own published figure, only when the indicator is published at
 *   the area's level (so an LSOA gets LSOA figures, never figures re-cut from another geography);
 * - `borough` is the parent borough's summary as shipped with the indicator (the publisher's own
 *   figure, or the export's sum of LSOA numerators over the sum of LSOA denominators);
 * - `london` is the sum of the 33 borough numerators over the sum of their denominators, worked out
 *   here only when every borough has both parts. Rates are never averaged.
 * Missing, suppressed and unpublished values stay null with the reason, never 0.
 */
import { LONDON_BOROUGHS } from '../../boroughs.js';
import { getLookups } from '../../real/geo.js';
import { areaStatus, getIndicator, getIndicatorMeta, type IndicatorData } from '../../real/indicators.js';
import type { AreaLevel, Provenance, SelectedArea } from '../../types.js';

/** A rate with its parts, as published. `rate` is a share (0–1) or a rate per 1,000 (see `unit`). */
export type Count = { numerator: number | null; denominator: number | null; rate: number | null };

export type RateUnit = 'share' | 'per_1000';

/**
 * Why the selected area has no figure of its own:
 * - `not_published`: the indicator is not published at the area's level;
 * - `absent`: published at that level, but the source has no row for this area;
 * - `suppressed`: withheld by the source for disclosure control;
 * - `missing`: listed by the source without a value.
 */
export type Gap = 'not_published' | 'absent' | 'suppressed' | 'missing';

export type AreaFigure = {
	indicatorId: string;
	/** Registry label. */
	label: string;
	/** Completes "{n} of {d} {base} ({rate}) …", e.g. "are aged 65 and over". */
	predicate: string;
	/** What the denominator counts, e.g. "residents" or "households". */
	base: string;
	unit: RateUnit;
	/** Resolution the source publishes the indicator at. */
	nativeLevel: AreaLevel;
	period: string;
	/** The selected area's own figure (for a borough, the borough figure). */
	area: Count;
	/** Why `area` is empty; null when it has a value. */
	areaGap: Gap | null;
	/** Parent borough summary when the selected area is smaller than a borough; null otherwise. */
	borough: Count | null;
	/** Sum of the 33 borough numerators over the sum of their denominators. */
	london: Count;
	/** Source of the figure the summary leads with (the area's own, else the borough summary). */
	provenance: Provenance;
};

export type AreaFigures = {
	requested: SelectedArea;
	/** Level of the selected area from the ONS lookups; null when the code is not a London area. */
	level: AreaLevel | null;
	/** The borough the area lies in, or null when the area could not be placed in one. */
	borough: { code: string; name: string } | null;
	figures: AreaFigure[];
	/** Ids of indicators that could not be loaded (left out of `figures`). */
	unavailable: string[];
};

type Spec = { id: string; predicate: string; base: string };

/**
 * Rates with published numerators and denominators, one or two per theme. Native resolutions
 * differ (LSOA, MSOA, ward, borough), so most areas get a mix of own and borough figures.
 */
export const EXPLAIN_INDICATORS: Spec[] = [
	{ id: 'census21_age_65_plus', base: 'residents', predicate: 'are aged 65 and over' },
	{ id: 'c21_age_0to17', base: 'residents', predicate: 'are aged 0 to 17' },
	{
		id: 'census21_disabled_limited_a_lot',
		base: 'residents',
		predicate: 'are disabled with day-to-day activities limited a lot'
	},
	{
		id: 'census21_unpaid_care_20h_plus',
		base: 'residents aged 5 and over',
		predicate: 'provide 20 or more hours of unpaid care a week'
	},
	{
		id: 'census21_cannot_speak_english_well',
		base: 'residents aged 3 and over',
		predicate: 'cannot speak English well or at all'
	},
	{
		id: 'dwp_cilif_rel_bhc',
		base: 'children under 16',
		predicate: 'live in relative low income families (before housing costs)'
	},
	{
		id: 'fp24_households_fuel_poor',
		base: 'households',
		predicate: 'are estimated to be in fuel poverty (Low Income Low Energy Efficiency measure)'
	},
	{
		id: 'mhclg_ta_households',
		base: 'households',
		predicate: 'were in temporary accommodation on the snapshot date'
	}
];

const EMPTY: Count = { numerator: null, denominator: null, rate: null };

export type AreaPlacement = { level: AreaLevel; borough: { code: string; name: string } };

/**
 * Level and borough of a selected area, from the ONS lookups. A borough code is placed without
 * fetching the lookups. Null when the code is not a London LSOA, MSOA, ward or borough.
 */
export async function boroughForArea(
	area: SelectedArea,
	fetchFn: typeof fetch = fetch
): Promise<AreaPlacement | null> {
	const code = area.code.trim().toUpperCase();
	const borough = LONDON_BOROUGHS.find((b) => b.code === code);
	if (borough) return { level: 'borough', borough: { code: borough.code, name: borough.name } };
	const lookups = await getLookups(fetchFn);
	const found = lookups.area(code);
	const parent = lookups.parentBorough(code);
	const name = parent ? lookups.name(parent) : null;
	if (!found || !parent || !name) return null;
	return { level: found.level, borough: { code: parent, name } };
}

function read(data: IndicatorData, code: string): { count: Count; gap: Gap | null } {
	const status = areaStatus(data, code);
	if (status !== 'available') return { count: EMPTY, gap: status };
	const v = data.values[code]!;
	return { count: { numerator: v.numerator, denominator: v.denominator, rate: v.value }, gap: null };
}

/** London from borough parts; empty unless all 33 boroughs have a numerator and denominator. */
export function londonFromBoroughs(data: IndicatorData, multiplier: number): Count {
	let numerator = 0;
	let denominator = 0;
	for (const b of LONDON_BOROUGHS) {
		const v = data.values[b.code];
		if (!v || v.numerator === null || v.denominator === null || data.meta.suppressed.includes(b.code)) {
			return EMPTY;
		}
		numerator += v.numerator;
		denominator += v.denominator;
	}
	return { numerator, denominator, rate: denominator > 0 ? (numerator / denominator) * multiplier : null };
}

async function figureFor(
	spec: Spec,
	code: string,
	placed: AreaPlacement,
	fetchFn: typeof fetch
): Promise<AreaFigure> {
	const meta = await getIndicatorMeta(spec.id, fetchFn);
	if (!meta) throw new Error(`Indicator "${spec.id}" is not in the registry`);
	const levels = meta.levels.map((l) => l.level);
	const isBorough = placed.level === 'borough';

	const [boroughData, ownData] = await Promise.all([
		levels.includes('borough') ? getIndicator(spec.id, 'borough', fetchFn) : null,
		!isBorough && levels.includes(placed.level) ? getIndicator(spec.id, placed.level, fetchFn) : null
	]);
	const areaData = isBorough ? boroughData : ownData;

	const own = areaData
		? read(areaData, isBorough ? placed.borough.code : code)
		: { count: EMPTY, gap: 'not_published' as const };
	const borough = !isBorough && boroughData ? read(boroughData, placed.borough.code).count : null;
	const lead = own.gap === null ? areaData : (boroughData ?? areaData);
	if (!lead) throw new Error(`Indicator "${spec.id}" has no data for ${placed.level} or borough`);

	return {
		indicatorId: meta.id,
		label: lead.meta.label,
		predicate: spec.predicate,
		base: spec.base,
		unit: meta.value_type === 'rate_per_1000' ? 'per_1000' : 'share',
		nativeLevel: meta.native_resolution,
		period: meta.period_note ?? meta.period,
		area: own.count,
		areaGap: own.gap,
		borough,
		london: boroughData ? londonFromBoroughs(boroughData, meta.multiplier ?? 1) : EMPTY,
		provenance: lead.meta.provenance
	};
}

/** Published figures for the selected area (or its borough summary), its borough and London. */
export async function getAreaFigures(area: SelectedArea, fetchFn: typeof fetch = fetch): Promise<AreaFigures> {
	const placed = await boroughForArea(area, fetchFn);
	if (!placed) return { requested: area, level: null, borough: null, figures: [], unavailable: [] };
	const code = area.code.trim().toUpperCase();
	const settled = await Promise.allSettled(EXPLAIN_INDICATORS.map((spec) => figureFor(spec, code, placed, fetchFn)));
	const figures: AreaFigure[] = [];
	const unavailable: string[] = [];
	settled.forEach((r, i) => {
		if (r.status === 'fulfilled') figures.push(r.value);
		else unavailable.push(EXPLAIN_INDICATORS[i].id);
	});
	return { requested: area, level: placed.level, borough: placed.borough, figures, unavailable };
}
