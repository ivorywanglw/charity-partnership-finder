/**
 * The words the Ask tool understands, and the filter values they map to. The keyword parser and
 * the model prompt both use this list, so the model can only ever choose values listed here.
 */
import { LONDON_BOROUGHS } from '../../boroughs.js';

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

export type IndicatorDef = { id: string; label: string; source: string; keywords: string[] };

/** Need indicators named in the Place spec. Ids are what `p.indicator` holds in the URL. */
export const INDICATORS: IndicatorDef[] = [
	{
		id: 'age_65_plus',
		label: 'Aged 65 and over',
		source: 'Census 2021',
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
		id: 'bad_health',
		label: 'Bad or very bad health',
		source: 'Census 2021',
		keywords: ['bad health', 'very bad health', 'poor health', 'ill health', 'ill-health']
	},
	{
		id: 'disability',
		label: 'Disability',
		source: 'Census 2021',
		keywords: ['disability', 'disabilities', 'disabled']
	},
	{
		id: 'unpaid_care',
		label: 'Provides unpaid care',
		source: 'Census 2021',
		keywords: ['unpaid care', 'unpaid carers', 'carers', 'young carers', 'caring responsibilities']
	},
	{
		id: 'no_car',
		label: 'Households with no car or van',
		source: 'Census 2021',
		keywords: ['no car', 'no cars', 'without a car', 'car-free', 'car free', 'no vehicle', 'car ownership']
	},
	{
		id: 'social_rented',
		label: 'Social rented housing',
		source: 'Census 2021',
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
		id: 'unemployed',
		label: 'Unemployed',
		source: 'Census 2021',
		keywords: ['unemployment', 'unemployed', 'jobless', 'out of work', 'worklessness']
	},
	{
		id: 'no_qualifications',
		label: 'No qualifications',
		source: 'Census 2021',
		keywords: ['no qualifications', 'without qualifications', 'low skills']
	},
	{
		id: 'language_not_english',
		label: 'Main language not English',
		source: 'Census 2021',
		keywords: [
			'main language not english',
			'english not main language',
			'non-english speakers',
			'non english speakers',
			'limited english',
			'esol',
			'english as a second language',
			'language barriers'
		]
	},
	{
		id: 'imd_2025',
		label: 'Index of Multiple Deprivation 2025 (composite)',
		source: 'MHCLG English Indices of Deprivation',
		keywords: ['deprivation', 'deprived', 'imd', 'multiple deprivation', 'disadvantaged areas']
	},
	{
		id: 'fuel_poverty',
		label: 'Fuel poverty',
		source: 'DESNZ',
		keywords: ['fuel poverty', 'fuel poor', 'energy bills', 'cold homes', 'heating costs']
	},
	{
		id: 'children_low_income',
		label: 'Children in low-income families',
		source: 'DWP',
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
		id: 'homelessness',
		label: 'Homelessness and temporary accommodation',
		source: 'MHCLG',
		keywords: ['homelessness', 'homeless', 'temporary accommodation', 'rough sleeping', 'rough sleepers']
	}
];

export type AssetTypeDef = { id: string; label: string; keywords: string[] };

/** Things that can be shown as points. `p.assets` holds a comma-separated list of these ids. */
export const ASSET_TYPES: AssetTypeDef[] = [
	{
		id: 'charity',
		label: 'Charities (registered addresses)',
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
		label: 'Services',
		keywords: ['services', 'service', 'support services', 'support']
	},
	{
		id: 'care_service',
		label: 'Registered care services',
		keywords: [
			'care homes',
			'care home',
			'home care',
			'care services',
			'registered care',
			'nursing homes',
			'nursing home',
			'domiciliary care',
			'cqc'
		]
	},
	{ id: 'school', label: 'Schools', keywords: ['schools', 'school', 'academies', 'academy'] },
	{
		id: 'gp',
		label: 'GP practices',
		keywords: ['gp', 'gps', 'gp practices', 'gp surgeries', 'doctors', 'surgeries', 'health centres', 'health centre']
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
			'community halls'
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
		id: 'sports',
		label: 'Sports facilities',
		keywords: [
			'sports facilities',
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
		id: 'transport',
		label: 'Transport stops',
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
