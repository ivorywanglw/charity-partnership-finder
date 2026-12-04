/**
 * ILLUSTRATIVE data for Expansion candidates. Every value here is fake.
 * The functions are shaped like the future place-data API ("get expansion candidates for an
 * indicator and activity"), so real data can replace them without touching the components.
 */
import { ILLUSTRATIVE, LONDON_BOROUGHS, fakeBoroughValues, seeded } from '#lib/place/fake.js';
import type { Provenance } from '#lib/place/types.js';

export type NeedIndicator = {
	id: string;
	label: string;
	/** What the numerator and denominator count, e.g. "residents aged 65+" of "residents". */
	numeratorLabel: string;
	denominatorLabel: string;
	/** The real source this will come from once data lands. Shown so users know what to expect. */
	plannedSource: string;
};

export type Activity = {
	id: string;
	label: string;
	/** UK-CAT-like tags that count as relevant provision (illustrative mapping, shown in the UI). */
	tags: string[];
};

/** Where a borough's provision count comes from. */
export type ProvisionSource = 'service_directory' | 'declared_area';

export type ExpansionRow = {
	code: string;
	name: string;
	need: { numerator: number | null; denominator: number | null; rate: number | null };
	provision: {
		count: number | null;
		residents: number | null;
		/** count / residents * 10,000; null when either is missing. Zero is a real value. */
		per10k: number | null;
		source: ProvisionSource;
		nationalExcluded: boolean;
	};
};

export type ExpansionData = {
	indicator: NeedIndicator;
	activity: Activity;
	rows: ExpansionRow[];
	needProvenance: Provenance;
	provisionProvenance: Provenance;
};

const INDICATORS: NeedIndicator[] = [
	{
		id: 'age-65-plus',
		label: 'Residents aged 65 and over',
		numeratorLabel: 'residents aged 65+',
		denominatorLabel: 'residents',
		plannedSource: 'Census 2021 TS007'
	},
	{
		id: 'bad-health',
		label: 'Bad or very bad health',
		numeratorLabel: 'residents in bad or very bad health',
		denominatorLabel: 'residents',
		plannedSource: 'Census 2021 TS037'
	},
	{
		id: 'unpaid-care',
		label: 'Provides unpaid care',
		numeratorLabel: 'residents providing unpaid care',
		denominatorLabel: 'residents aged 5+',
		plannedSource: 'Census 2021 TS039'
	},
	{
		id: 'children-low-income',
		label: 'Children in low-income families',
		numeratorLabel: 'children in low-income families',
		denominatorLabel: 'children under 16',
		plannedSource: 'DWP Children in Low Income Families'
	},
	{
		id: 'unemployed',
		label: 'Unemployed',
		numeratorLabel: 'unemployed residents',
		denominatorLabel: 'residents aged 16+',
		plannedSource: 'Census 2021 TS066'
	}
];

const ACTIVITIES: Activity[] = [
	{ id: 'older-people', label: 'Older people', tags: ['Older people', 'Social isolation', 'Befriending'] },
	{ id: 'children-youth', label: 'Children and youth', tags: ['Children', 'Young people', 'Youth work'] },
	{ id: 'mental-health', label: 'Mental health', tags: ['Mental health', 'Counselling', 'Wellbeing'] },
	{ id: 'food', label: 'Food', tags: ['Food banks', 'Community meals', 'Food poverty'] },
	{ id: 'housing', label: 'Housing', tags: ['Housing', 'Homelessness', 'Tenancy support'] },
	{ id: 'employment', label: 'Employment', tags: ['Employment', 'Skills and training', 'Job seeking'] },
	{ id: 'arts-culture', label: 'Arts and culture', tags: ['Arts', 'Culture', 'Heritage'] },
	{ id: 'sport', label: 'Sport', tags: ['Sport', 'Physical activity', 'Recreation'] }
];

/** Boroughs with an open service directory (per the spec's feed inventory); others fall back. */
const DIRECTORY_BOROUGHS = new Set(['E09000018', 'E09000021']);

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

export async function listNeedIndicators(): Promise<NeedIndicator[]> {
	await tick();
	return INDICATORS;
}

export async function listActivities(): Promise<Activity[]> {
	await tick();
	return ACTIVITIES;
}

/** Borough need and relevant provision for one indicator and one activity (ILLUSTRATIVE). */
export async function getExpansionData(indicatorId: string, activityId: string): Promise<ExpansionData> {
	await tick();
	const indicator = INDICATORS.find((i) => i.id === indicatorId) ?? INDICATORS[0];
	const activity = ACTIVITIES.find((a) => a.id === activityId) ?? ACTIVITIES[0];
	const need = new Map(fakeBoroughValues(indicator.id).map((v) => [v.code, v]));

	const rows: ExpansionRow[] = LONDON_BOROUGHS.map((b) => {
		const n = need.get(b.code);
		const residents = Math.round(80000 + seeded(b.code) * 260000);
		const r = seeded(`${activity.id}:${b.code}`);
		// About 3% missing, a few true zeros, the rest 0.5 to 9 per 10,000 residents.
		const count = r < 0.03 ? null : r < 0.09 ? 0 : Math.round((residents / 10000) * (0.5 + r * 8.5));
		return {
			code: b.code,
			name: b.name,
			need: { numerator: n?.numerator ?? null, denominator: n?.denominator ?? null, rate: n?.value ?? null },
			provision: {
				count,
				residents: count === null ? null : residents,
				per10k: count === null ? null : (count / residents) * 10000,
				source: DIRECTORY_BOROUGHS.has(b.code) ? 'service_directory' : 'declared_area',
				nationalExcluded: true
			}
		};
	});

	return {
		indicator,
		activity,
		rows,
		needProvenance: {
			...ILLUSTRATIVE,
			source_id: 'illustrative-expansion-need',
			title: `${indicator.label}: illustrative values (planned source: ${indicator.plannedSource})`,
			resolution: 'borough',
			method: 'Fake numerator and denominator per borough, generated for interface development.'
		},
		provisionProvenance: {
			...ILLUSTRATIVE,
			source_id: 'illustrative-expansion-provision',
			title: `${activity.label} provision: illustrative counts`,
			resolution: 'borough',
			method:
				'Fake counts of relevant services or charities per borough. Real data will count service-directory entries where a borough publishes one, and otherwise charities declaring they operate in the borough, excluding national charities.'
		}
	};
}
