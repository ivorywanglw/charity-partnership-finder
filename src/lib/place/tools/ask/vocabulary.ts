/**
 * The words the Ask tool understands, and the filter values they map to. The keyword parser and
 * the model prompt both use this list, so the model can only ever choose values listed here.
 *
 * Indicator ids are real ids from the indicator registry (static/place/data/indicators/registry.json,
 * read by `real/indicators.ts`), and each label is that registry entry's label. Point kinds are the
 * real community-asset types from `real/assets.ts`, plus charities (registered addresses, from
 * `real/charities.ts`) and services (Open Sessions listings, from `real/services.ts`).
 * The list is static so the parser stays synchronous and deterministic; `data.ts` reads the live
 * registry for each chosen indicator's levels, period and sources.
 */
import { LONDON_BOROUGHS } from '../../boroughs.js';
import type { AssetType } from '../../real/assets.js';

export const MODE_IDS = ['around', 'needs', 'expansion'] as const;
export type ModeId = (typeof MODE_IDS)[number];

export const MODE_LABELS: Record<ModeId, string> = {
	around: 'Around me',
	needs: 'Needs vs provision',
	expansion: 'Expansion candidates'
};

/** Words that ask for a mode outright. Checked in this order: the first mode with a match wins. */
export const MODE_KEYWORDS: { id: ModeId; keywords: string[] }[] = [
	{
		id: 'expansion',
		keywords: [
			'expand',
			'expanding',
			'expansion',
			'grow into',
			'move into',
			'new area',
			'new areas',
			'where to open',
			'where should we',
			'candidate areas',
			'candidates',
			'worth investigating'
		]
	},
	{
		id: 'needs',
		keywords: [
			'needs',
			'need',
			'provision',
			'gap',
			'gaps',
			'compare',
			'comparison',
			'distribution',
			'across london',
			'by borough',
			'choropleth'
		]
	},
	{
		id: 'around',
		keywords: [
			'near',
			'nearby',
			'near me',
			'around',
			'around me',
			'close to',
			'local to',
			'within',
			'walking distance',
			'in my area'
		]
	}
];

/** `id` is a registry indicator id; `label` is the registry label. */
export type IndicatorDef = { id: string; label: string; keywords: string[] };

/**
 * Need indicators a question can name. Every id is in the indicator registry. Where the registry
 * has the same measure at two resolutions, the finer published one is used (e.g. LSOA 65+ rather
 * than MSOA 65+). Ranks and deciles are never offered: deprivation words map to published scores.
 */
export const INDICATORS: IndicatorDef[] = [
	// Population and age
	{
		id: 'census21_age_65_plus',
		label: 'Residents aged 65 and over',
		keywords: [
			'older people',
			'older person',
			'older adults',
			'older residents',
			'elderly',
			'pensioners',
			'pensioner',
			'seniors',
			'senior citizens',
			'aged 65',
			'65+',
			'over 65s',
			'over-65s',
			'later life',
			'old age'
		]
	},
	{
		id: 'c21_age_75plus',
		label: 'Residents aged 75 and over (share of residents)',
		keywords: ['aged 75', '75+', 'over 75s', 'over-75s']
	},
	{
		id: 'c21_age_85plus',
		label: 'Residents aged 85 and over (share of residents)',
		keywords: ['aged 85', '85+', 'over 85s', 'over-85s', 'oldest old']
	},
	{
		id: 'c21_age_0to4',
		label: 'Children aged 0 to 4 (share of residents)',
		keywords: ['under 5s', 'under-5s', 'under fives', 'under-fives', 'early years', 'babies', 'toddlers', 'preschool children']
	},
	{
		id: 'c21_age_0to15',
		label: 'Children aged 0 to 15 (share of residents)',
		keywords: ['children', 'kids', 'under 16s', 'under-16s']
	},
	{
		id: 'c21_age_0to17',
		label: 'Children and young people aged 0 to 17 (share of residents)',
		keywords: ['children and young people', 'under 18s', 'under-18s']
	},
	{
		id: 'c21_age_16to24',
		label: 'Young people aged 16 to 24 (share of residents)',
		keywords: ['young people', 'young adults', '16 to 24', '16-24']
	},
	{
		id: 'c21_pop_usual_residents',
		label: 'Usual resident population',
		keywords: ['population', 'how many people live']
	},
	// Health, disability and care
	{
		id: 'census21_bad_health',
		label: 'Residents in bad or very bad health',
		keywords: ['bad health', 'very bad health', 'poor health', 'ill health', 'ill-health']
	},
	{
		id: 'census21_disabled_limited_a_lot',
		label: 'Disabled under the Equality Act, day-to-day activities limited a lot',
		keywords: ['disability', 'disabilities', 'disabled', 'disabled people']
	},
	{
		id: 'census21_unpaid_care_20h_plus',
		label: 'Residents providing 20+ hours unpaid care a week',
		keywords: ['unpaid care', 'unpaid carers', 'carers', 'young carers', 'caring responsibilities']
	},
	// Income and poverty
	{
		id: 'dwp_cilif_rel_bhc',
		label: 'Children (under 16) in relative low income families, before housing costs',
		keywords: [
			'child poverty',
			'children in poverty',
			'children in low income families',
			'children in low-income families',
			'low income families',
			'low-income families'
		]
	},
	{
		id: 'dwp_cilif_rel_ahc',
		label: 'Children (under 16) in relative low income families, after housing costs',
		keywords: ['child poverty after housing costs', 'after housing costs']
	},
	{
		id: 'fp24_households_fuel_poor',
		label: 'Households in fuel poverty (LILEE)',
		keywords: ['fuel poverty', 'fuel poor', 'energy bills', 'cold homes', 'heating costs']
	},
	// Housing and homelessness
	{
		id: 'census21_hh_social_rented',
		label: 'Households in social rented housing',
		keywords: [
			'social housing',
			'social rented',
			'social renting',
			'council housing',
			'council homes',
			'council estates',
			'housing association'
		]
	},
	{
		id: 'mhclg_hl_owed_duty',
		label: 'Households assessed as owed a prevention or relief duty (quarter)',
		keywords: ['homelessness', 'homeless', 'homelessness duty', 'homelessness assessments']
	},
	{
		id: 'mhclg_hl_prevention_duty',
		label: 'Households threatened with homelessness, prevention duty owed (quarter)',
		keywords: ['threatened with homelessness', 'at risk of homelessness', 'homelessness prevention']
	},
	{
		id: 'mhclg_ta_households',
		label: 'Households in temporary accommodation (snapshot)',
		keywords: ['temporary accommodation', 'households in temporary accommodation']
	},
	{
		id: 'mhclg_ta_households_with_children',
		label: 'Households with children in temporary accommodation (snapshot)',
		keywords: ['children in temporary accommodation', 'families in temporary accommodation']
	},
	{
		id: 'mhclg_ta_bnb_households',
		label: 'Households in B&B temporary accommodation (snapshot)',
		keywords: ['bed and breakfast', 'bed and breakfast accommodation']
	},
	// Work and skills
	{
		id: 'census21_unemployed',
		label: 'Residents aged 16+ who are unemployed',
		keywords: ['unemployment', 'unemployed', 'jobless', 'out of work', 'worklessness']
	},
	{
		id: 'census21_no_qualifications',
		label: 'Residents aged 16+ with no qualifications',
		keywords: ['no qualifications', 'without qualifications', 'low skills']
	},
	// Language
	{
		id: 'c21_mainlang_not_english',
		label: 'Main language is not English',
		keywords: [
			'main language not english',
			'main language is not english',
			'english not main language',
			'non-english speakers',
			'non english speakers'
		]
	},
	{
		id: 'census21_cannot_speak_english_well',
		label: 'Residents who cannot speak English well or at all',
		keywords: [
			'cannot speak english',
			"can't speak english",
			'limited english',
			'poor english',
			'esol',
			'english as a second language',
			'language barriers'
		]
	},
	{
		id: 'census21_hh_no_english_main_language',
		label: 'Households where no one has English as a main language',
		keywords: ['households where no one speaks english', 'no one speaks english']
	},
	// Transport
	{
		id: 'census21_hh_no_car',
		label: 'Households with no car or van',
		keywords: ['no car', 'no cars', 'without a car', 'car-free', 'car free', 'no vehicle', 'car ownership']
	},
	// Deprivation (IMD 2025, composite index): published scores only, never ranks or deciles
	{
		id: 'imd25_imd_score',
		label: 'IoD2025 Index of Multiple Deprivation: score',
		keywords: ['deprivation', 'deprived', 'imd', 'multiple deprivation', 'disadvantaged areas']
	},
	{
		id: 'imd25_income_score',
		label: 'IoD2025 Income Deprivation domain: score',
		keywords: ['income deprivation', 'low income', 'poverty']
	},
	{
		id: 'imd25_idaopi_score',
		label: 'IoD2025 Income Deprivation Affecting Older People Index (IDAOPI): score',
		keywords: ['pensioner poverty', 'older people in poverty', 'income deprivation affecting older people', 'idaopi']
	},
	{
		id: 'imd25_idaci_score',
		label: 'IoD2025 Income Deprivation Affecting Children Index (IDACI): score',
		keywords: ['income deprivation affecting children', 'idaci']
	},
	{
		id: 'imd25_employment_score',
		label: 'IoD2025 Employment Deprivation domain: score',
		keywords: ['employment deprivation']
	},
	{
		id: 'imd25_education_score',
		label: 'IoD2025 Education, Skills and Training domain: score',
		keywords: ['education deprivation', 'skills deprivation']
	},
	{
		id: 'imd25_health_score',
		label: 'IoD2025 Health Deprivation and Disability domain: score',
		keywords: ['health deprivation']
	},
	{
		id: 'imd25_crime_score',
		label: 'IoD2025 Crime domain: score',
		keywords: ['crime', 'crime deprivation']
	},
	{
		id: 'imd25_barriers_score',
		label: 'IoD2025 Barriers to Housing and Services domain: score',
		keywords: ['barriers to housing and services', 'access to services']
	},
	{
		id: 'imd25_living_env_score',
		label: 'IoD2025 Living Environment domain: score',
		keywords: ['living environment', 'poor housing conditions']
	}
];

/** Charities and services are point kinds too, but come from their own loaders, not the assets export. */
export type PointKindId = AssetType | 'charity' | 'service';

export type AssetTypeDef = { id: PointKindId; label: string; keywords: string[] };

/**
 * Things that can be shown as points. `p.assets` holds a comma-separated list of these ids. Every
 * real asset type except `other` is listed, under the id used by `real/assets.ts`.
 */
export const ASSET_TYPES: AssetTypeDef[] = [
	{
		id: 'charity',
		label: 'Charities (registered address, not a service location)',
		keywords: [
			'charities',
			'charity',
			'organisations',
			'organizations',
			'community groups',
			'voluntary groups',
			'nonprofits',
			'non-profits'
		]
	},
	{
		id: 'service',
		label: 'Services (Open Sessions activity listings)',
		keywords: ['services', 'service', 'support services', 'activity sessions', 'open sessions', 'exercise classes']
	},
	{
		id: 'school',
		label: 'Schools',
		keywords: ['schools', 'school', 'academies', 'academy', 'primary schools', 'secondary schools']
	},
	{
		id: 'gp_practice',
		label: 'GP practices',
		keywords: ['gp', 'gps', 'gp practice', 'gp practices', 'gp surgeries', 'doctors', 'surgeries', 'health centres', 'health centre']
	},
	{ id: 'pharmacy', label: 'Pharmacies', keywords: ['pharmacy', 'pharmacies', 'chemist', 'chemists'] },
	{
		id: 'dentist',
		label: 'Dentists',
		keywords: ['dentist', 'dentists', 'dental practice', 'dental practices', 'dental surgeries']
	},
	{
		id: 'hospital_clinic',
		label: 'Hospitals and clinics',
		keywords: ['hospital', 'hospitals', 'clinic', 'clinics']
	},
	{
		id: 'care_home',
		label: 'Care homes',
		keywords: ['care homes', 'care home', 'nursing homes', 'nursing home', 'residential care', 'residential homes']
	},
	{ id: 'library', label: 'Libraries', keywords: ['library', 'libraries'] },
	{
		id: 'community_centre',
		label: 'Community centres',
		keywords: [
			'community centre',
			'community centres',
			'community center',
			'community centers',
			'community hall',
			'community halls',
			'village hall',
			'village halls'
		]
	},
	{
		id: 'place_of_worship',
		label: 'Places of worship',
		keywords: [
			'places of worship',
			'place of worship',
			'churches',
			'church',
			'mosques',
			'mosque',
			'synagogues',
			'synagogue',
			'temples',
			'temple',
			'gurdwaras',
			'gurdwara'
		]
	},
	{
		id: 'sports_facility',
		label: 'Sports facilities',
		keywords: [
			'sports facilities',
			'sports facility',
			'sports',
			'sport',
			'leisure centres',
			'leisure centre',
			'gyms',
			'gym',
			'swimming pools',
			'swimming pool'
		]
	},
	{
		id: 'park_open_space',
		label: 'Parks and open spaces',
		keywords: ['parks', 'park', 'open space', 'open spaces', 'green space', 'green spaces', 'playgrounds', 'playground']
	},
	{
		id: 'food_bank_social_support',
		label: 'Food banks and social support',
		keywords: ['food banks', 'food bank', 'foodbanks', 'foodbank', 'food pantry', 'food pantries', 'social support']
	},
	{
		id: 'youth_centre',
		label: 'Youth provision',
		keywords: ['youth centres', 'youth centre', 'youth clubs', 'youth club', 'youth provision', 'youth services']
	},
	{
		id: 'transport_stop',
		label: 'Public transport stops',
		keywords: ['transport stops', 'bus stops', 'bus stop', 'stations', 'station', 'tube', 'public transport']
	}
];

/** Borough names plus common short forms (matched after "&" becomes "and"). */
export const BOROUGH_ALIASES: { code: string; keywords: string[] }[] = LONDON_BOROUGHS.map((b) => ({
	code: b.code,
	keywords: [b.name.toLowerCase()]
}));

const extra: Record<string, string[]> = {
	E09000001: ['the city'],
	E09000002: ['barking', 'dagenham'],
	E09000013: ['hammersmith', 'fulham'],
	E09000020: ['kensington', 'chelsea'],
	E09000021: ['kingston'],
	E09000027: ['richmond'],
	E09000033: ['city of westminster']
};
for (const entry of BOROUGH_ALIASES) entry.keywords.push(...(extra[entry.code] ?? []));

/** London sub-regions span several boroughs, so they become a note, not a filter. */
export const SUBREGIONS = [
	'north east london',
	'north west london',
	'south east london',
	'south west london',
	'east london',
	'west london',
	'north london',
	'south london',
	'central london',
	'inner london',
	'outer london'
];

/** Postcode areas that cover London. Used to spot postcode districts such as E1, SE15 or EC1A. */
export const LONDON_POSTCODE_AREAS = [
	'EC',
	'WC',
	'NW',
	'SE',
	'SW',
	'BR',
	'CR',
	'DA',
	'EN',
	'HA',
	'IG',
	'KT',
	'RM',
	'SM',
	'TW',
	'UB',
	'WD',
	'E',
	'N',
	'W'
];

export const RADIUS_MIN_KM = 0.1;
export const RADIUS_MAX_KM = 50;

/** URL parameter keys (`p.<key>`) the Ask tool writes. */
export const PARAM_KEYS = {
	indicator: 'indicator',
	assetTypes: 'assets',
	radiusKm: 'radius',
	borough: 'borough',
	near: 'near'
} as const;
