/**
 * Needs vs provision data access.
 *
 * ILLUSTRATIVE: every value returned here is generated in the browser from a seed. Nothing is real.
 * The exported functions are shaped like the future real API (async, typed), so real data can
 * replace their bodies without touching the components. Keep the fake generators private.
 */
import type { FeatureCollection } from 'geojson';
import { ILLUSTRATIVE, LONDON_BOROUGHS, seeded } from '#lib/place/fake.js';
import type { AreaLevel, EvidenceType, Provenance } from '#lib/place/types.js';
import lsoaManifest from '#lib/place/published/layers/london-lsoa-2021.json';

/** How a value reads: a share (0.142 → 14.2%) or a rate per 1,000 (0.0142 → 14.2 per 1,000). */
export type IndicatorUnit = 'percent' | 'per_1000';

export type IndicatorTheme =
	| 'Population'
	| 'Health and care'
	| 'Housing'
	| 'Work and income'
	| 'Education and skills'
	| 'Transport';

export const THEME_ORDER: IndicatorTheme[] = [
	'Population',
	'Health and care',
	'Housing',
	'Work and income',
	'Education and skills',
	'Transport'
];

export type Indicator = {
	id: string;
	label: string;
	theme: IndicatorTheme;
	description: string;
	unit: IndicatorUnit;
	/** Who the rate is out of, e.g. "residents" or "households". */
	denominator_label: string;
	/** The finest geography the source publishes. Neighbourhood detail needs 'lsoa'. */
	native_resolution: AreaLevel;
	/** Evidence type of the planned real source (the values shown now are illustrative). */
	evidence_type: EvidenceType;
	source_name: string;
	period: string;
	/** true: a higher value means more people facing the issue. null: descriptive context only. */
	higher_is_worse: boolean | null;
	/** Provision activity shown first for this indicator. */
	suggested_activity: string;
};

/** One area's value. `value` is numerator / denominator; null means no data (missing or suppressed). */
export type AreaValue = {
	code: string;
	name: string;
	/** Borough code for an LSOA. */
	parent_code?: string;
	numerator: number | null;
	denominator: number | null;
	value: number | null;
};

export type ValueLevel = 'borough' | 'lsoa';

export type IndicatorValues = {
	indicator: Indicator;
	level: ValueLevel;
	rows: AreaValue[];
	provenance: Provenance[];
	illustrative: boolean;
};

export type ProvisionActivity = { id: string; label: string };

/** Where a borough's count came from. */
export type ProvisionBasis = 'open_referral' | 'declared_areas';

export type ProvisionRow = {
	code: string;
	name: string;
	/** Listed services or charities for the activity. null means no data, distinct from 0. */
	count: number | null;
	basis: ProvisionBasis;
};

export type ProvisionCounts = {
	activity: ProvisionActivity;
	rows: ProvisionRow[];
	method: string;
	provenance: Provenance[];
	illustrative: boolean;
};

export const DEFAULT_INDICATOR_ID = 'age-65-plus';

export const PROVISION_METHOD =
	"Open Referral UK services where published, otherwise charities' declared areas of operation";

export const LSOA_BOUNDARY_URL = lsoaManifest.url;

const INDICATORS: Indicator[] = [
	{
		id: 'age-65-plus',
		label: 'Population aged 65+',
		theme: 'Population',
		description: 'Residents aged 65 and over.',
		unit: 'percent',
		denominator_label: 'residents',
		native_resolution: 'lsoa',
		evidence_type: 'survey_estimate',
		source_name: 'ONS Census 2021, TS007A Age by five-year age bands',
		period: 'Census day 2021',
		higher_is_worse: null,
		suggested_activity: 'older-people'
	},
	{
		id: 'bad-health',
		label: 'Bad or very bad health',
		theme: 'Health and care',
		description: 'Residents describing their general health as bad or very bad.',
		unit: 'percent',
		denominator_label: 'residents',
		native_resolution: 'lsoa',
		evidence_type: 'survey_estimate',
		source_name: 'ONS Census 2021, TS037 General health',
		period: 'Census day 2021',
		higher_is_worse: true,
		suggested_activity: 'health'
	},
	{
		id: 'disability-limited-a-lot',
		label: 'Disability limiting day-to-day activities a lot',
		theme: 'Health and care',
		description: 'Residents disabled under the Equality Act whose day-to-day activities are limited a lot.',
		unit: 'percent',
		denominator_label: 'residents',
		native_resolution: 'lsoa',
		evidence_type: 'survey_estimate',
		source_name: 'ONS Census 2021, TS038 Disability',
		period: 'Census day 2021',
		higher_is_worse: true,
		suggested_activity: 'disability'
	},
	{
		id: 'unpaid-care-20h',
		label: 'Unpaid care of 20+ hours a week',
		theme: 'Health and care',
		description: 'Residents aged 5 and over providing 20 or more hours of unpaid care a week.',
		unit: 'percent',
		denominator_label: 'residents aged 5 and over',
		native_resolution: 'lsoa',
		evidence_type: 'survey_estimate',
		source_name: 'ONS Census 2021, TS039 Provision of unpaid care',
		period: 'Census day 2021',
		higher_is_worse: true,
		suggested_activity: 'carers'
	},
	{
		id: 'social-rented',
		label: 'Social rented households',
		theme: 'Housing',
		description: 'Households renting from a council or housing association.',
		unit: 'percent',
		denominator_label: 'households',
		native_resolution: 'lsoa',
		evidence_type: 'survey_estimate',
		source_name: 'ONS Census 2021, TS054 Tenure',
		period: 'Census day 2021',
		higher_is_worse: null,
		suggested_activity: 'housing'
	},
	{
		id: 'temporary-accommodation',
		label: 'Households in temporary accommodation',
		theme: 'Housing',
		description: 'Households placed in temporary accommodation by the council.',
		unit: 'per_1000',
		denominator_label: 'households',
		native_resolution: 'borough',
		evidence_type: 'administrative_count',
		source_name: 'MHCLG, Statutory homelessness: detailed local authority tables',
		period: 'Quarter end',
		higher_is_worse: true,
		suggested_activity: 'housing'
	},
	{
		id: 'unemployment',
		label: 'Unemployment (claimant count)',
		theme: 'Work and income',
		description: 'Residents aged 16 to 64 claiming unemployment-related benefits.',
		unit: 'percent',
		denominator_label: 'residents aged 16 to 64',
		native_resolution: 'lsoa',
		evidence_type: 'administrative_count',
		source_name: 'DWP Claimant count, via Nomis',
		period: 'Monthly',
		higher_is_worse: true,
		suggested_activity: 'employment'
	},
	{
		id: 'children-low-income',
		label: 'Children in low-income families',
		theme: 'Work and income',
		description: 'Children aged 0 to 15 in families with relative low income before housing costs.',
		unit: 'percent',
		denominator_label: 'children aged 0 to 15',
		native_resolution: 'ward',
		evidence_type: 'administrative_count',
		source_name: 'DWP and HMRC, Children in low income families: local area statistics',
		period: 'Financial year',
		higher_is_worse: true,
		suggested_activity: 'children'
	},
	{
		id: 'no-qualifications',
		label: 'No qualifications',
		theme: 'Education and skills',
		description: 'Residents aged 16 and over with no formal qualifications.',
		unit: 'percent',
		denominator_label: 'residents aged 16 and over',
		native_resolution: 'lsoa',
		evidence_type: 'survey_estimate',
		source_name: 'ONS Census 2021, TS067 Highest level of qualification',
		period: 'Census day 2021',
		higher_is_worse: true,
		suggested_activity: 'employment'
	},
	{
		id: 'no-car',
		label: 'Households without a car or van',
		theme: 'Transport',
		description: 'Households with no car or van available.',
		unit: 'percent',
		denominator_label: 'households',
		native_resolution: 'lsoa',
		evidence_type: 'survey_estimate',
		source_name: 'ONS Census 2021, TS045 Car or van availability',
		period: 'Census day 2021',
		higher_is_worse: null,
		suggested_activity: 'transport'
	}
];

const ACTIVITIES: ProvisionActivity[] = [
	{ id: 'advice', label: 'Advice and benefits' },
	{ id: 'carers', label: 'Carer support' },
	{ id: 'children', label: 'Children and families' },
	{ id: 'transport', label: 'Community transport' },
	{ id: 'disability', label: 'Disability support' },
	{ id: 'employment', label: 'Employment and skills' },
	{ id: 'food', label: 'Food support' },
	{ id: 'health', label: 'Health and wellbeing' },
	{ id: 'housing', label: 'Housing and homelessness' },
	{ id: 'older-people', label: "Older people's support" }
];

/* ---------- Public API (illustrative bodies) ---------- */

export async function listIndicators(): Promise<Indicator[]> {
	return INDICATORS;
}

export async function listProvisionActivities(): Promise<ProvisionActivity[]> {
	return ACTIVITIES;
}

/** Values for every area at `level`. LSOA values exist only for LSOA-native indicators. */
export async function getIndicatorValues(indicatorId: string, level: ValueLevel): Promise<IndicatorValues> {
	const indicator = INDICATORS.find((i) => i.id === indicatorId);
	if (!indicator) throw new Error(`Unknown indicator: ${indicatorId}`);
	if (level === 'lsoa' && indicator.native_resolution !== 'lsoa') {
		throw new Error(`${indicator.label} is not published for LSOAs`);
	}
	const rows = level === 'lsoa' ? await fakeLsoaRows(indicator) : fakeBoroughRows(indicator);
	return { indicator, level, rows, provenance: [indicatorProvenance(indicator, level)], illustrative: true };
}

/** Listed services per borough for one activity. */
export async function getProvisionCounts(activityId: string): Promise<ProvisionCounts> {
	const activity = ACTIVITIES.find((a) => a.id === activityId) ?? ACTIVITIES[0];
	const rows: ProvisionRow[] = LONDON_BOROUGHS.map((b) => {
		const basis: ProvisionBasis = seeded(`oruk:${b.code}`) < 0.3 ? 'open_referral' : 'declared_areas';
		const r = seeded(`provision:${activity.id}:${b.code}`);
		const scale = b.code === 'E09000001' ? 6 : 48;
		const count = r < 0.04 ? null : r < 0.09 ? 0 : Math.round(1 + r * scale);
		return { code: b.code, name: b.name, count, basis };
	});
	return {
		activity,
		rows,
		method: PROVISION_METHOD,
		provenance: [
			{
				...ILLUSTRATIVE,
				source_id: 'illustrative-needs-provision',
				title: `Illustrative provision counts: ${activity.label}`,
				resolution: 'borough',
				method: `${PROVISION_METHOD}. Registered addresses are not counted.`,
				attribution: `${ILLUSTRATIVE.attribution} Planned method: ${PROVISION_METHOD}.`
			}
		],
		illustrative: true
	};
}

export type LsoaRef = { code: string; name: string; parent_code: string };

let lsoaIndex: Promise<LsoaRef[]> | null = null;

/** LSOA codes, names and parent borough codes, read once from the published boundary file. */
export function loadLsoaIndex(): Promise<LsoaRef[]> {
	lsoaIndex ??= fetch(LSOA_BOUNDARY_URL)
		.then((res) => {
			if (!res.ok) throw new Error(`LSOA boundaries: HTTP ${res.status}`);
			return res.json() as Promise<FeatureCollection>;
		})
		.then((fc) =>
			fc.features.map((f) => ({
				code: String(f.properties?.code ?? ''),
				name: String(f.properties?.name ?? ''),
				parent_code: String(f.properties?.parent_code ?? '')
			}))
		)
		.catch((err) => {
			lsoaIndex = null;
			throw err;
		});
	return lsoaIndex;
}

/* ---------- Illustrative generators (private) ---------- */

type DenominatorBase =
	| 'residents'
	| 'residents_5_plus'
	| 'residents_16_plus'
	| 'residents_16_64'
	| 'children_0_15'
	| 'households';

/** Fake value range (as a share) and denominator base per indicator. */
const FAKE: Record<string, { base: DenominatorBase; range: [number, number] }> = {
	'age-65-plus': { base: 'residents', range: [0.05, 0.19] },
	'bad-health': { base: 'residents', range: [0.03, 0.08] },
	'disability-limited-a-lot': { base: 'residents', range: [0.05, 0.1] },
	'unpaid-care-20h': { base: 'residents_5_plus', range: [0.015, 0.045] },
	'social-rented': { base: 'households', range: [0.08, 0.45] },
	'temporary-accommodation': { base: 'households', range: [0.002, 0.035] },
	unemployment: { base: 'residents_16_64', range: [0.025, 0.075] },
	'children-low-income': { base: 'children_0_15', range: [0.1, 0.38] },
	'no-qualifications': { base: 'residents_16_plus', range: [0.1, 0.26] },
	'no-car': { base: 'households', range: [0.18, 0.72] }
};

const BOROUGH_SHARE: Record<DenominatorBase, number> = {
	residents: 1,
	residents_5_plus: 0.94,
	residents_16_plus: 0.8,
	residents_16_64: 0.68,
	children_0_15: 0.19,
	households: 0.42
};

const LSOA_TYPICAL: Record<DenominatorBase, number> = {
	residents: 1650,
	residents_5_plus: 1550,
	residents_16_plus: 1320,
	residents_16_64: 1120,
	children_0_15: 310,
	households: 690
};

function boroughPopulation(code: string): number {
	return code === 'E09000001' ? 8600 : Math.round(160000 + seeded(`population:${code}`) * 240000);
}

function noData(code: string, name: string, parent_code?: string): AreaValue {
	return { code, name, parent_code, numerator: null, denominator: null, value: null };
}

function fakeBoroughRows(indicator: Indicator): AreaValue[] {
	const { base, range } = FAKE[indicator.id];
	const [lo, hi] = range;
	return LONDON_BOROUGHS.map((b) => {
		const suppressed =
			seeded(`${indicator.id}:missing:${b.code}`) < 0.05 ||
			(indicator.native_resolution === 'ward' && b.code === 'E09000001');
		if (suppressed) return noData(b.code, b.name);
		const denominator = Math.round(boroughPopulation(b.code) * BOROUGH_SHARE[base]);
		const share = lo + seeded(`${indicator.id}:${b.code}`) * (hi - lo);
		const numerator = Math.round(denominator * share);
		return { code: b.code, name: b.name, numerator, denominator, value: numerator / denominator };
	});
}

async function fakeLsoaRows(indicator: Indicator): Promise<AreaValue[]> {
	const index = await loadLsoaIndex();
	const { base, range } = FAKE[indicator.id];
	const middle = (range[0] + range[1]) / 2;
	const boroughShare = new Map(fakeBoroughRows(indicator).map((r) => [r.code, r.value]));
	return index.map((l) => {
		if (seeded(`${indicator.id}:missing:${l.code}`) < 0.025) return noData(l.code, l.name, l.parent_code);
		const centre = boroughShare.get(l.parent_code) ?? middle;
		const share = Math.min(1, centre * (0.45 + seeded(`${indicator.id}:${l.code}`) * 1.1));
		const denominator = Math.round(LSOA_TYPICAL[base] * (0.75 + seeded(`size:${l.code}`) * 0.6));
		const numerator = Math.round(denominator * share);
		return {
			code: l.code,
			name: l.name,
			parent_code: l.parent_code,
			numerator,
			denominator,
			value: numerator / denominator
		};
	});
}

function indicatorProvenance(indicator: Indicator, level: ValueLevel): Provenance {
	return {
		...ILLUSTRATIVE,
		source_id: `illustrative-needs-${indicator.id}-${level}`,
		title: `Illustrative values: ${indicator.label}`,
		resolution: level,
		method: `Generated in the browser for interface development. Planned source: ${indicator.source_name}.`,
		attribution: `${ILLUSTRATIVE.attribution} Planned source: ${indicator.source_name} (${indicator.period}).`
	};
}
