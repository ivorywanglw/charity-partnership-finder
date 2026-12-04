/**
 * Needs vs provision data access, on real London data from the static loaders in
 * `#lib/place/real/`:
 *
 * - need indicators (Census 2021, IMD 2025, DESNZ, DWP, MHCLG) from `indicators.ts`, each at its
 *   native resolution plus the borough summary the export provides;
 * - provision from `charities.ts` (`getBoroughProvision`: charities whose self-declared area of
 *   operation lists the borough) and, where relevant, Open Sessions physical-activity sessions from
 *   `services.ts`.
 *
 * Every function takes an optional `fetchFn` (tests pass a tiny fake). Missing values stay null,
 * never 0, and carry the source's reason (suppressed, missing or not published).
 */
import { LONDON_BOROUGHS } from '#lib/place/boroughs.js';
import {
	getBoroughProvision,
	listUkcatCategories,
	provenance as charitiesProvenance
} from '#lib/place/real/charities.js';
import {
	areaStatus,
	getIndicator,
	listAreas,
	listIndicators as listIndicatorMeta,
	listThemes as listIndicatorThemes,
	provenance as indicatorProvenance,
	type AreaValueStatus,
	type IndicatorLevelBasis,
	type IndicatorMeta,
	type IndicatorValueType
} from '#lib/place/real/indicators.js';
import { loadServices, provenance as servicesProvenance } from '#lib/place/real/services.js';
import type { AreaLevel, EvidenceType, Provenance } from '#lib/place/types.js';

type Fetch = typeof fetch;

/** How a value reads. `percent`: a 0-1 share shown as %. `per_1000`: already per 1,000. */
export type IndicatorUnit =
	'percent' | 'per_1000' | 'count' | 'score' | 'rank' | 'decile' | 'average_rank';

export type IndicatorTheme = { id: string; label: string };

/** What one figure measures, so it can be formatted and labelled. */
export type Measure = {
	unit: IndicatorUnit;
	/** The source's unit text, e.g. "per 1,000 households" or "rank of 33,755 English LSOAs (1 = most deprived)". */
	unit_label: string;
	/** Who a rate is out of, as published, e.g. "All households". null for scores, ranks and counts. */
	denominator_label: string | null;
	/** Short form for "3,210 of 22,600 households". null when there is no denominator. */
	denominator_noun: string | null;
};

export type Indicator = Measure & {
	id: string;
	label: string;
	/** Theme id from the registry, e.g. `housing_homelessness`. */
	theme: string;
	theme_label: string;
	/** The source's caveats, or ''. */
	description: string;
	numerator_label: string | null;
	/** When set, value = numerator / denominator × multiplier, so borough figures pool into a London rate. */
	multiplier: number | null;
	/** The finest geography the source publishes. Values are shown only here and at the borough summary. */
	native_resolution: AreaLevel;
	/** Levels with values, native first. Includes `borough` when a borough summary exists. */
	levels: AreaLevel[];
	/** How the borough level was produced, or null when there is no borough level. */
	borough_basis: IndicatorLevelBasis | null;
	evidence_type: EvidenceType;
	evidence_detail: string | null;
	source_id: string;
	source_name: string;
	period: string;
	/** true: a higher value means more people facing the issue. false: lower is worse (ranks, deciles). null: context. */
	higher_is_worse: boolean | null;
	/** In the short default picker list. */
	featured: boolean;
	/** UK-CAT category suggested first for provision (see ACTIVITY_RULES). */
	suggested_activity: string;
};

/** One area's value. `value` is null when the source gives none: see `status`. */
export type AreaValue = {
	code: string;
	name: string;
	/** Parent borough code for a ward, MSOA or LSOA. */
	parent_code?: string;
	numerator: number | null;
	denominator: number | null;
	value: number | null;
	/** `available` (may be 0), `suppressed` (disclosure control), `missing` (listed without a value), `absent` (not published). */
	status: AreaValueStatus;
	/** The source's own marker for this area, explained, e.g. "nil or negligible (DWP disclosure control)". */
	note?: string;
};

export type IndicatorValues = {
	indicator: Indicator;
	level: AreaLevel;
	basis: IndicatorLevelBasis;
	/** Label at this level: an official borough summary can be a different measure (e.g. an average score). */
	label: string;
	measure: Measure;
	/** How this level was produced, when it is not simply the native publication. */
	method: string | null;
	/** Every area at this level, sorted by code. */
	rows: AreaValue[];
	provenance: Provenance[];
};

/** A UK-CAT top-level category, used as the provision activity. */
export type ProvisionActivity = { id: string; label: string; charities: number };

export type ProvisionRow = {
	code: string;
	name: string;
	/** Local charities declaring this borough and tagged in the category. null means no data, distinct from 0. */
	count: number | null;
	/** Every local charity declaring the borough, tagged or not: the denominator for `count`. */
	total: number | null;
	/** Open Sessions sessions at venues in the borough. null when not shown for this category. */
	sessions: number | null;
};

export type ProvisionCounts = {
	activity: ProvisionActivity;
	rows: ProvisionRow[];
	method: string;
	/** True when Open Sessions counts are shown for this category. */
	sessions_relevant: boolean;
	/** How sessions were counted, or null when they are not shown. */
	sessions_method: string | null;
	provenance: Provenance[];
};

export const DEFAULT_INDICATOR_ID = 'census21_age_65_plus';

export const PROVISION_METHOD =
	'Local charities: charities whose self-declared area of operation on the Charity Commission register lists the borough and that carry a UK-CAT tag in the chosen category. National charities and charities that operate Throughout London are excluded, so a big head office does not count as local provision. Registered addresses are not used. No London borough publishes an open Open Referral UK feed, so every borough is counted the same way, from declared areas of operation';

/** UK-CAT categories for which Open Sessions physical-activity sessions are relevant provision. */
export const OPEN_SESSIONS_CATEGORIES: readonly string[] = ['LE', 'HE'];

/**
 * Human-authored link from an indicator to the UK-CAT category suggested first. Shown in the
 * interface so it can be challenged; the first matching rule wins, then the theme default.
 */
export const ACTIVITY_RULES: readonly { match: RegExp; category: string; why: string }[] = [
	{ match: /unpaid_care/, category: 'SC', why: 'unpaid carers' },
	{
		match: /qualifications|_education_|adult_skills|children_young_people/,
		category: 'ED',
		why: 'education and skills'
	},
	{ match: /^imd25_health_/, category: 'HE', why: 'health deprivation' },
	{ match: /^imd25_employment_/, category: 'EC', why: 'employment deprivation' },
	{ match: /^imd25_crime_/, category: 'CJ', why: 'crime' },
	{
		match: /^imd25_(barriers|sub_geographical|sub_wider|sub_indoors)/,
		category: 'HO',
		why: 'housing and access to services'
	}
];

/** Theme default for ACTIVITY_RULES. */
export const THEME_ACTIVITY: Readonly<Record<string, string>> = {
	population_age: 'SW',
	health_disability_care: 'HE',
	income_poverty: 'SW',
	housing_homelessness: 'HO',
	work_skills: 'EC',
	language: 'ED',
	transport: 'SW',
	deprivation_index: 'SW'
};

const FALLBACK_ACTIVITY = 'SW';

export function suggestedActivity(id: string, theme: string): string {
	return (
		ACTIVITY_RULES.find((r) => r.match.test(id))?.category ??
		THEME_ACTIVITY[theme] ??
		FALLBACK_ACTIVITY
	);
}

/** Why the suggested category was chosen, for display: "the indicator is about unpaid carers". */
export function suggestionReason(
	indicator: Pick<Indicator, 'id' | 'theme' | 'theme_label'>
): string {
	const rule = ACTIVITY_RULES.find((r) => r.match.test(indicator.id));
	if (rule) return `the indicator is about ${rule.why}`;
	if (THEME_ACTIVITY[indicator.theme])
		return `the indicator is in the “${indicator.theme_label}” theme`;
	return 'no closer match was set';
}

const UNIT_BY_VALUE_TYPE: Record<IndicatorValueType, IndicatorUnit> = {
	proportion: 'percent',
	rate_per_1000: 'per_1000',
	count: 'count',
	score: 'score',
	rank: 'rank',
	decile: 'decile',
	average_rank: 'average_rank'
};

const BOROUGH_NAME = new Map(LONDON_BOROUGHS.map((b) => [b.code, b.name]));

/** "All usual residents aged 16+ (not …)" → "usual residents aged 16+". */
export function denominatorNoun(label: string | null | undefined): string | null {
	if (!label) return null;
	const short = label
		.split(/\s\(|,/)[0]
		.trim()
		.replace(/^all\s+/i, '');
	if (!short) return null;
	return short.charAt(0).toLowerCase() + short.slice(1);
}

function toIndicator(
	meta: IndicatorMeta,
	themes: Map<string, string>,
	sources: Map<string, string>
): Indicator {
	const borough = meta.levels.find((l) => l.level === 'borough');
	const hasFraction = meta.value_type === 'proportion' || meta.value_type === 'rate_per_1000';
	const denominator = hasFraction ? (meta.denominator_label ?? null) : null;
	return {
		id: meta.id,
		label: meta.label,
		theme: meta.theme,
		theme_label: themes.get(meta.theme) ?? meta.theme,
		description: meta.caveats ?? '',
		unit: UNIT_BY_VALUE_TYPE[meta.value_type] ?? 'score',
		unit_label: meta.unit,
		denominator_label: denominator,
		denominator_noun: denominatorNoun(denominator),
		numerator_label: meta.numerator_label ?? null,
		multiplier: meta.multiplier,
		native_resolution: meta.native_resolution,
		levels: meta.levels.map((l) => l.level),
		borough_basis: borough?.basis ?? null,
		evidence_type: meta.evidence_type,
		evidence_detail: meta.evidence_detail ?? null,
		source_id: meta.source_id,
		source_name: sources.get(meta.source_id) ?? meta.source_id,
		period: meta.period_note ? `${meta.period} (${meta.period_note})` : meta.period,
		higher_is_worse: meta.higher_is_worse,
		featured: meta.featured,
		suggested_activity: suggestedActivity(meta.id, meta.theme)
	};
}

/* ---------- Indicators ---------- */

/** Themes for grouping indicators, in display order. */
export async function listThemes(fetchFn: Fetch = fetch): Promise<IndicatorTheme[]> {
	return listIndicatorThemes(fetchFn);
}

/** Every indicator in the real registry, in theme order, then by label. */
export async function listIndicators(fetchFn: Fetch = fetch): Promise<Indicator[]> {
	const [metas, themes, sources] = await Promise.all([
		listIndicatorMeta(fetchFn),
		listIndicatorThemes(fetchFn),
		indicatorProvenance(fetchFn)
	]);
	const themeLabel = new Map(themes.map((t) => [t.id, t.label]));
	const themeOrder = new Map(themes.map((t, i) => [t.id, i]));
	const sourceTitle = new Map(sources.map((s) => [s.source_id, s.title]));
	return metas
		.map((m) => toIndicator(m, themeLabel, sourceTitle))
		.sort(
			(a, b) =>
				(themeOrder.get(a.theme) ?? themes.length) - (themeOrder.get(b.theme) ?? themes.length) ||
				a.label.localeCompare(b.label, 'en-GB')
		);
}

/**
 * Values for every area at `level`, which must be one of the indicator's `levels` (its native
 * resolution or its borough summary). Rows cover every area the export lists at that level, so an
 * area without a value appears as No data with its reason.
 */
export async function getIndicatorValues(
	indicatorId: string,
	level: AreaLevel,
	fetchFn: Fetch = fetch
): Promise<IndicatorValues> {
	const [indicators, data, areas] = await Promise.all([
		listIndicators(fetchFn),
		getIndicator(indicatorId, level, fetchFn),
		listAreas(level, fetchFn)
	]);
	const indicator = indicators.find((i) => i.id === indicatorId);
	if (!indicator) throw new Error(`Unknown indicator: ${indicatorId}`);

	const { meta } = data;
	const codes = new Set([...Object.keys(areas), ...Object.keys(data.values)]);
	const rows: AreaValue[] = [...codes].sort().map((code) => {
		const area = areas[code];
		const v = data.values[code] ?? null;
		const status = areaStatus(data, code);
		const flag = meta.flags[code];
		const row: AreaValue = {
			code,
			name: area?.name ?? BOROUGH_NAME.get(code) ?? code,
			numerator: v?.numerator ?? null,
			denominator: v?.denominator ?? null,
			value: status === 'available' ? (v?.value ?? null) : null,
			status
		};
		if (level !== 'borough' && area?.borough_code) row.parent_code = area.borough_code;
		if (flag) row.note = meta.flag_meanings[flag] ?? flag;
		return row;
	});

	return {
		indicator,
		level,
		basis: meta.basis,
		label: meta.label,
		measure: {
			unit: indicator.unit,
			unit_label: meta.unit,
			denominator_label: indicator.denominator_label,
			denominator_noun: indicator.denominator_noun
		},
		method: meta.method ?? null,
		rows,
		provenance: [meta.provenance]
	};
}

/** Parent borough of a ward, MSOA or LSOA (a borough returns itself); null when unknown. */
export async function getAreaParent(
	code: string,
	level: AreaLevel,
	fetchFn: Fetch = fetch
): Promise<string | null> {
	if (level === 'borough') return BOROUGH_NAME.has(code) ? code : null;
	const areas = await listAreas(level, fetchFn);
	return areas[code]?.borough_code ?? null;
}

/* ---------- Provision ---------- */

/** UK-CAT top-level categories, by name. */
export async function listProvisionActivities(
	fetchFn: Fetch = fetch
): Promise<ProvisionActivity[]> {
	const categories = await listUkcatCategories(fetchFn);
	return categories
		.map((c) => ({ id: c.code, label: c.name, charities: c.charities }))
		.sort((a, b) => a.label.localeCompare(b.label, 'en-GB'));
}

type SessionCounts = {
	byBorough: Map<string, number>;
	unplaced: number;
	retrieved_at: string | null;
};

async function countSessions(fetchFn: Fetch): Promise<SessionCounts> {
	const data = await loadServices(fetchFn);
	const byBorough = new Map<string, number>();
	let unplaced = 0;
	for (const s of data.services) {
		if (s.borough_code && BOROUGH_NAME.has(s.borough_code)) {
			byBorough.set(s.borough_code, (byBorough.get(s.borough_code) ?? 0) + 1);
		} else unplaced++;
	}
	return { byBorough, unplaced, retrieved_at: data.retrieved_at };
}

function sessionsMethod(counts: SessionCounts): string {
	const when = counts.retrieved_at ? `, retrieved ${counts.retrieved_at}` : '';
	const unplaced =
		counts.unplaced > 0
			? ` ${counts.unplaced} ${counts.unplaced === 1 ? 'session has' : 'sessions have'} no borough and ${counts.unplaced === 1 ? 'is' : 'are'} left out.`
			: '';
	return `Open Sessions (London Sport${when}) lists physical activity sessions such as sport, dance and walking, not a general directory of services. Each count is the sessions whose venue is in the borough; a borough with none listed shows 0. Shown for Leisure and Health because physical activity is part of both.${unplaced}`;
}

/**
 * Provision per borough for one UK-CAT category (`activityId`, e.g. `HE`): the local charity count
 * with its denominator, plus Open Sessions session counts for the categories where they are relevant.
 */
export async function getProvisionCounts(
	activityId: string,
	fetchFn: Fetch = fetch
): Promise<ProvisionCounts> {
	const activities = await listProvisionActivities(fetchFn);
	const activity = activities.find((a) => a.id === activityId.trim().toUpperCase());
	if (!activity) throw new Error(`Unknown activity category: ${activityId}`);
	const relevant = OPEN_SESSIONS_CATEGORIES.includes(activity.id);

	const [provision, charitySources, sessions, serviceSources] = await Promise.all([
		getBoroughProvision(activity.id, fetchFn),
		charitiesProvenance(fetchFn),
		relevant ? countSessions(fetchFn) : Promise.resolve(null),
		relevant ? servicesProvenance(fetchFn) : Promise.resolve([] as Provenance[])
	]);
	const byCode = new Map(provision.map((p) => [p.borough, p]));
	const rows: ProvisionRow[] = LONDON_BOROUGHS.map((b) => {
		const p = byCode.get(b.code);
		return {
			code: b.code,
			name: b.name,
			count: p ? p.local : null,
			total: p ? p.local_total : null,
			sessions: sessions ? (sessions.byBorough.get(b.code) ?? 0) : null
		};
	});

	// Only the sources this comparison uses: not registered addresses, not trustee links.
	const usedCharitySources = charitySources.filter(
		(p) => p.evidence_type !== 'registered_address' && !/trustee/i.test(p.source_id)
	);
	return {
		activity,
		rows,
		method: PROVISION_METHOD,
		sessions_relevant: relevant,
		sessions_method: sessions ? sessionsMethod(sessions) : null,
		provenance: [...usedCharitySources, ...serviceSources]
	};
}
