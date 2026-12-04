/**
 * Human-authored table: which real need indicators are relevant to a charity's work, by UK-CAT
 * top-level category. Used by `communityNeed()` for the "Community needs alignment" criterion.
 *
 * Governance: same as the need ↔ activity mapping in the Place spec. Every row is reviewed by a
 * person; the owner is still to be confirmed. Indicator ids must exist in the indicator registry
 * (static/place/data/indicators/registry.json), be published at borough level, and have
 * `higher_is_worse: true` (a test checks this against the real registry).
 *
 * Categories with no clear borough need indicator (for example Arts, Religion, Animals) are left
 * out on purpose: for them the criterion is "not assessed", never a guess.
 */

export type NeedIndicatorRow = {
	/** UK-CAT top-level code, e.g. `HE`. */
	ukcat: string;
	category: string;
	/** Indicator ids from the Place indicator registry. */
	indicators: string[];
	rationale: string;
	owner: 'TBC';
};

export const NEED_INDICATORS: readonly NeedIndicatorRow[] = [
	{
		ukcat: 'CC',
		category: 'Childcare',
		indicators: ['dwp_cilif_rel_ahc', 'imd25_idaci_score'],
		rationale: 'Childcare matters most where many children grow up in low-income families.',
		owner: 'TBC'
	},
	{
		ukcat: 'CJ',
		category: 'Crime and Justice',
		indicators: ['imd25_crime_score'],
		rationale: 'The IoD crime domain measures the local risk of personal and material victimisation.',
		owner: 'TBC'
	},
	{
		ukcat: 'EC',
		category: 'Economic and community development',
		indicators: ['census21_unemployed', 'imd25_employment_score'],
		rationale: 'Employment and community development work responds to unemployment and employment deprivation.',
		owner: 'TBC'
	},
	{
		ukcat: 'ED',
		category: 'Education',
		indicators: ['census21_no_qualifications', 'imd25_education_score'],
		rationale: 'Education work responds to low qualifications and education deprivation.',
		owner: 'TBC'
	},
	{
		ukcat: 'HE',
		category: 'Health',
		indicators: ['census21_bad_health', 'imd25_health_score'],
		rationale: 'Health work responds to poor self-reported health and health deprivation.',
		owner: 'TBC'
	},
	{
		ukcat: 'HO',
		category: 'Housing',
		indicators: ['mhclg_ta_households', 'mhclg_hl_owed_duty'],
		rationale: 'Housing work responds to temporary accommodation and homelessness duties.',
		owner: 'TBC'
	},
	{
		ukcat: 'SC',
		category: 'Social care',
		indicators: ['census21_disabled_limited_a_lot', 'census21_unpaid_care_20h_plus'],
		rationale: 'Social care need is higher where more people are disabled or provide heavy unpaid care.',
		owner: 'TBC'
	},
	{
		ukcat: 'SW',
		category: 'Social welfare',
		indicators: ['imd25_income_score', 'fp24_households_fuel_poor'],
		rationale: 'Social welfare work responds to income deprivation and fuel poverty.',
		owner: 'TBC'
	}
];

/** Rows for a set of UK-CAT codes (any level: `HE101` counts as `HE`). */
export function rowsForUkcat(codes: readonly string[]): NeedIndicatorRow[] {
	const top = new Set(codes.map((c) => c.slice(0, 2).toUpperCase()));
	return NEED_INDICATORS.filter((r) => top.has(r.ukcat));
}
