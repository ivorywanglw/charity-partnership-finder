/**
 * Place data sources and licences, built from real provenance.
 *
 * Rows come from two inputs:
 *   1. the `provenance()` of every real Place loader (area lookups, need indicators, community
 *      assets, service locations, charities, funders) plus the pipeline-published layer manifests;
 *   2. a curated catalogue that names each source, says in plain words what Place uses it for, and
 *      lists the provenance `source_id` prefixes that belong to it.
 *
 * Status:
 *   - Live: real static data is exported for Place (at least one matching provenance record), or,
 *     for OpenCharities only, real data the workspace already fetches.
 *   - Internal only: the licence does not allow Place to republish the data (Connected Kingston,
 *     Hounslow Connect). Never shown as a layer, whatever provenance says.
 *   - Planned: in the Place plan, with no data exported yet.
 *
 * For Live rows the resolution, licence, attribution, evidence type and dates come from the
 * provenance records; the curated wording is only a fallback. A provenance record that matches no
 * catalogue entry still gets its own Live row, so nothing exported is left off the table.
 */
import type { EvidenceType, Provenance } from '#lib/place/types.js';
import type { LayerManifestEntry } from '#lib/place/manifest.js';
import { provenance as geoProvenance, resetGeoCache } from '../../real/geo.js';
import { provenance as indicatorProvenance, clearIndicatorCache } from '../../real/indicators.js';
import { provenance as assetProvenance, clearAssetsCache } from '../../real/assets.js';
import { provenance as serviceProvenance, clearServicesCache } from '../../real/services.js';
import { provenance as charityProvenance, clearCharitiesCache } from '../../real/charities.js';
import {
	provenance as funderProvenance,
	publisherLicences,
	clearFundersCache
} from '../../real/funders.js';

/** Live: real data in Place today. Internal only: never shown or republished. Planned: not built yet. */
export type SourceStatus = 'live' | 'internal' | 'planned';

export type SourceLicence = {
	/** SPDX-style id where one exists (OGL-UK-3.0, CC-BY-4.0, ODbL-1.0 ...), or 'none' / 'unstated' / 'unchecked'. */
	id: string;
	url?: string;
};

/** A curated catalogue entry. Live rows take their facts from provenance; these are the fallbacks. */
export type PlaceSourceSpec = {
	id: string;
	name: string;
	publisher: string;
	url?: string;
	/** What Place uses it for, in plain words. */
	usedFor: string;
	/** Native resolution, used until provenance gives the real one. */
	resolution: string;
	licence: SourceLicence;
	/** Extra licence terms worth knowing, e.g. share-alike or per-publisher licences. Always shown. */
	licenceTerms?: string;
	/** Attribution used when the provenance records disagree or there are none. */
	attribution: string;
	evidenceTypes: EvidenceType[];
	evidenceNote?: string;
	/** False when the licence does not allow Place to republish the data (internal analysis only). */
	redistributable: boolean;
	/** Provenance `source_id` prefixes that belong to this source (whole hyphen-separated words). */
	sourceIdPrefixes?: string[];
	/** Real data the workspace already fetches live (not a Place export). Counts as Live. */
	workspace?: string;
};

export type PlaceSource = {
	id: string;
	name: string;
	publisher: string;
	url?: string;
	usedFor: string;
	/** Native resolution(s), from provenance for Live rows. */
	resolution: string;
	licences: SourceLicence[];
	licenceTerms?: string;
	/** The attribution statement to show wherever the data appears. */
	attribution: string;
	evidenceTypes: EvidenceType[];
	evidenceNote?: string;
	status: SourceStatus;
	redistributable: boolean;
	/** Which parts of Place draw on it (e.g. "Need indicators", "Map layers"). */
	usedIn: string[];
	/** Titles of published map layers built from this source. */
	layers?: string[];
	/** Provenance records behind this row, one per `source_id`. */
	provenance?: Provenance[];
	/** Date of the data: one date, or "earliest to latest" across its records. */
	asOf?: string;
};

export const STATUS_ORDER: SourceStatus[] = ['live', 'internal', 'planned'];

export const STATUS_LABELS: Record<SourceStatus, string> = {
	live: 'Live',
	internal: 'Internal only',
	planned: 'Planned'
};

export const EVIDENCE_LABELS: Record<EvidenceType, string> = {
	administrative_count: 'Administrative count',
	survey_estimate: 'Survey estimate',
	modelled_estimate: 'Modelled estimate',
	composite_index: 'Composite index',
	reference_geography: 'Reference geography',
	directory_listing: 'Directory listing',
	registered_address: 'Registered address',
	illustrative: 'Illustrative'
};

const LICENCES: Record<string, { label: string; url?: string }> = {
	'OGL-UK-3.0': {
		label: 'Open Government Licence v3.0',
		url: 'https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/'
	},
	'CC-BY-4.0': { label: 'CC BY 4.0', url: 'https://creativecommons.org/licenses/by/4.0/' },
	'CC-BY-SA-4.0': { label: 'CC BY-SA 4.0', url: 'https://creativecommons.org/licenses/by-sa/4.0/' },
	'ODbL-1.0': { label: 'ODbL 1.0', url: 'https://opendatacommons.org/licenses/odbl/1-0/' },
	'CDLA-Permissive-2.0': { label: 'CDLA Permissive 2.0', url: 'https://cdla.dev/permissive-2-0/' },
	none: { label: 'No open data licence' },
	unstated: { label: 'No licence stated' },
	unchecked: { label: 'Licence not yet checked' }
};

/** Human label for a licence id. Unknown ids are shown as they are. */
export function licenceLabel(id: string): string {
	return LICENCES[id]?.label ?? id;
}

/** Licence link: the explicit URL if given, otherwise the standard one for that licence. */
export function licenceUrl(licence: SourceLicence): string | undefined {
	return licence.url ?? LICENCES[licence.id]?.url;
}

const LICENCE_PATTERNS: [RegExp, string][] = [
	[/^OGL(-UK)?[-\s]*v?\.?3/i, 'OGL-UK-3.0'],
	[/^CC[-\s]*BY[-\s]*SA[-\s]*4/i, 'CC-BY-SA-4.0'],
	[/^CC[-\s]*BY[-\s]*4/i, 'CC-BY-4.0'],
	[/^ODbL/i, 'ODbL-1.0'],
	[/^CDLA[-\s]*Permissive[-\s]*2/i, 'CDLA-Permissive-2.0']
];

/**
 * Licence ids in a provenance `licence` field, which may hold several separated by ";" and may be
 * free text ("CC BY-SA 4.0 (GrantNav); original publisher licences retained per publisher").
 * Known licences are normalised to their id; other single-word ids pass through; prose is dropped.
 */
export function parseLicenceIds(raw: string): string[] {
	const ids: string[] = [];
	for (const part of raw.split(';').map((p) => p.trim())) {
		if (!part || part.toLowerCase() === 'n/a') continue;
		const known = LICENCE_PATTERNS.find(([re]) => re.test(part))?.[1];
		const id = known ?? (/\s/.test(part) ? null : part);
		if (id && !ids.includes(id)) ids.push(id);
	}
	return ids;
}

const RESOLUTIONS: Record<string, string> = {
	borough: 'Borough (local authority)',
	ward: 'Ward',
	msoa: 'MSOA',
	lsoa: 'LSOA (about 1,500 people)'
};

/** Human label for a resolution such as `lsoa` or `borough`. Free text passes through unchanged. */
export function resolutionLabel(resolution: string): string {
	return RESOLUTIONS[resolution.trim().toLowerCase()] ?? resolution.trim();
}

const capitalise = (s: string) => (s ? s[0].toUpperCase() + s.slice(1) : s);

/** Distinct resolutions across provenance records, e.g. "LSOA 2021; Local authority (LTLA 2021)". */
function joinResolutions(records: Provenance[]): string {
	const seen = new Map<string, string>();
	for (const p of records) {
		for (const part of p.resolution.split(';')) {
			const label = capitalise(resolutionLabel(part));
			if (label && !seen.has(label.toLowerCase())) seen.set(label.toLowerCase(), label);
		}
	}
	return [...seen.values()].join('; ');
}

function dateRange(records: Provenance[]): string | undefined {
	const dates = [...new Set(records.map((p) => p.as_of).filter(Boolean))].sort();
	if (!dates.length) return undefined;
	return dates.length === 1 ? dates[0] : `${dates[0]} to ${dates[dates.length - 1]}`;
}

const OGL: SourceLicence = { id: 'OGL-UK-3.0' };
const UNCHECKED: SourceLicence = { id: 'unchecked' };
const OGL_ATTRIBUTION = 'Contains public sector information licensed under the Open Government Licence v3.0.';
const PLANNED_LICENCE_NOTE = 'Checked against the publisher’s terms before any data is published.';

/**
 * Curated catalogue: names, plain-words use and source_id prefixes. Order is the display order
 * within each status. Licences for Planned and Internal only rows are as recorded in the Place plan
 * and on the publishers' pages (checked 2026-12-04).
 */
export const PLACE_SOURCE_CATALOGUE: PlaceSourceSpec[] = [
	{
		id: 'ons-geography',
		name: 'ONS boundaries and area lookups',
		publisher: 'Office for National Statistics (Open Geography Portal)',
		url: 'https://geoportal.statistics.gov.uk/',
		usedFor:
			'Borough, ward, MSOA and LSOA boundaries on the map, area names, and the lookups that place each area in its borough (LSOA to MSOA to borough is an exact fit; LSOA to ward is a best fit). Also files assets and services under a borough.',
		resolution: 'Borough, ward, MSOA and LSOA',
		licence: OGL,
		attribution:
			'Source: Office for National Statistics licensed under the Open Government Licence v.3.0. Contains OS data © Crown copyright and database right.',
		evidenceTypes: ['reference_geography'],
		redistributable: true,
		sourceIdPrefixes: ['ons-lad', 'ons-lsoa', 'ons-lsoa21', 'ons-msoa', 'ons-wd', 'ons-oa21']
	},
	{
		id: 'census-2021',
		name: 'Census 2021 (via Nomis)',
		publisher: 'Office for National Statistics',
		url: 'https://www.nomisweb.co.uk/sources/census_2021',
		usedFor:
			'Need indicators such as people aged 65+, bad health, disability, unpaid care, no car, social renting, unemployment, no qualifications, language and proficiency in English.',
		resolution: 'LSOA',
		licence: OGL,
		attribution: 'Source: Office for National Statistics, Census 2021, via Nomis. Contains public sector information licensed under the Open Government Licence v3.0.',
		evidenceTypes: ['survey_estimate'],
		evidenceNote: 'Census counts, adjusted for non-response. Every rate is shown with its numerator and denominator.',
		redistributable: true,
		sourceIdPrefixes: ['ons-census21', 'census-2021', 'nomis']
	},
	{
		id: 'imd-2025',
		name: 'English Indices of Deprivation 2025 (IMD)',
		publisher: 'Ministry of Housing, Communities and Local Government',
		url: 'https://www.gov.uk/government/statistics/english-indices-of-deprivation-2025',
		usedFor:
			'Context only, labelled as a published composite index with a link to its method. Place builds no scores or rankings of its own from it.',
		resolution: 'LSOA',
		licence: OGL,
		attribution: OGL_ATTRIBUTION,
		evidenceTypes: ['composite_index'],
		redistributable: true,
		sourceIdPrefixes: ['mhclg-iod2025', 'imd']
	},
	{
		id: 'desnz-fuel-poverty',
		name: 'Sub-regional fuel poverty statistics',
		publisher: 'Department for Energy Security and Net Zero',
		url: 'https://www.gov.uk/government/collections/fuel-poverty-sub-regional-statistics',
		usedFor: 'Need indicator: households in fuel poverty.',
		resolution: 'LSOA',
		licence: OGL,
		attribution: OGL_ATTRIBUTION,
		evidenceTypes: ['modelled_estimate'],
		redistributable: true,
		sourceIdPrefixes: ['desnz-fuel-poverty', 'desnz']
	},
	{
		id: 'dwp-cilif',
		name: 'Children in Low Income Families: local area statistics',
		publisher: 'Department for Work and Pensions',
		url: 'https://www.gov.uk/government/collections/children-in-low-income-families-local-area-statistics',
		usedFor: 'Need indicator: children living in low income families.',
		resolution: 'Ward and local authority',
		licence: OGL,
		attribution: OGL_ATTRIBUTION,
		evidenceTypes: ['modelled_estimate'],
		evidenceNote: 'Built from benefit and tax records, calibrated to national survey totals.',
		redistributable: true,
		sourceIdPrefixes: ['dwp-cilif']
	},
	{
		id: 'mhclg-homelessness',
		name: 'Statutory homelessness and temporary accommodation',
		publisher: 'Ministry of Housing, Communities and Local Government',
		url: 'https://www.gov.uk/government/collections/homelessness-statistics',
		usedFor: 'Need indicators: households owed a homelessness duty and households in temporary accommodation.',
		resolution: 'Local authority',
		licence: OGL,
		attribution: OGL_ATTRIBUTION,
		evidenceTypes: ['administrative_count'],
		redistributable: true,
		sourceIdPrefixes: ['mhclg-homelessness']
	},
	{
		id: 'charity-commission',
		name: 'Charity Commission register',
		publisher: 'Charity Commission for England and Wales',
		url: 'https://register-of-charities.charitycommission.gov.uk/en/register/full-register-download',
		usedFor:
			'London charities: details, latest income and declared areas of operation. Registered addresses are mapped at their postcode centroid and labelled "Registered address, not a service location"; they are never used to work out rates or gaps. Shared trustees between charities are counts only: no trustee names or IDs are shown. Also picks which grant recipients count as London charities.',
		resolution: 'Charity',
		licence: OGL,
		attribution: 'Contains public sector information licensed under the Open Government Licence v3.0 (Charity Commission for England and Wales).',
		evidenceTypes: ['directory_listing', 'registered_address', 'administrative_count'],
		evidenceNote:
			'Areas of operation are self-declared and not verified. Shared trustees matched by name are lower confidence than those matched by trustee ID.',
		redistributable: true,
		sourceIdPrefixes: ['ccew', 'charity-commission']
	},
	{
		id: 'place-charities-provision',
		name: 'Charities declaring each borough (derived)',
		publisher: 'Place, from the Charity Commission register and UK-CAT',
		usedFor:
			'Borough provision counts in Needs vs provision: charities whose declared area of operation includes the borough, by UK-CAT category, with the borough totals as denominators.',
		resolution: 'Borough',
		licence: OGL,
		attribution:
			'Contains public sector information licensed under the Open Government Licence v3.0 (Charity Commission for England and Wales). UK Charity Activity Tags (UK-CAT), CC BY 4.0.',
		evidenceTypes: ['administrative_count'],
		evidenceNote: 'Areas of operation are self-declared and categories are modelled, so counts are a starting point worth investigating further.',
		redistributable: true,
		sourceIdPrefixes: ['place-charities-provision']
	},
	{
		id: 'uk-cat',
		name: 'UK Charity Activity Tags (UK-CAT)',
		publisher: 'UK Charity Classification project',
		url: 'https://charityclassification.org.uk/',
		usedFor: 'Activity tags for charities: filtering by activity and grouping borough provision by category.',
		resolution: 'Charity',
		licence: { id: 'CC-BY-4.0' },
		attribution: 'UK Charity Activity Tags, charityclassification.org.uk, licensed under CC BY 4.0.',
		evidenceTypes: ['modelled_estimate'],
		evidenceNote: 'Tags are assigned by keyword rules applied to charity text, so some will be wrong.',
		redistributable: true,
		sourceIdPrefixes: ['ukcat', 'uk-cat']
	},
	{
		id: 'opencharities',
		name: 'OpenCharities',
		publisher: 'OpenCharities (opencharities.uk)',
		url: 'https://opencharities.uk/data',
		usedFor:
			'The focus charity and peers the workspace already shows. Their map points are registered addresses, labelled "Registered address, not a service location".',
		resolution: 'Charity (registered address point)',
		licence: { id: 'unstated' },
		licenceTerms:
			'OpenCharities states no licence. The England and Wales register data it republishes is Charity Commission data under the Open Government Licence v3.0.',
		attribution: 'Charity data via OpenCharities, from the Charity Commission for England and Wales register.',
		evidenceTypes: ['registered_address', 'directory_listing'],
		redistributable: true,
		sourceIdPrefixes: ['opencharities'],
		workspace: 'Workspace (fetched live)'
	},
	{
		id: 'overture-places',
		name: 'Overture Maps Places',
		publisher: 'Overture Maps Foundation',
		url: 'https://docs.overturemaps.org/attribution/',
		usedFor: 'Community places in Around me where no official register covers the type: libraries, community centres, places of worship and other local places.',
		resolution: 'Point (place)',
		licence: { id: 'CDLA-Permissive-2.0' },
		attribution: '© OpenStreetMap contributors, Overture Maps Foundation.',
		evidenceTypes: ['directory_listing'],
		redistributable: true,
		sourceIdPrefixes: ['overture']
	},
	{
		id: 'openstreetmap',
		name: 'OpenStreetMap',
		publisher: 'OpenStreetMap contributors',
		url: 'https://www.openstreetmap.org/copyright',
		usedFor:
			'Supplements Overture for libraries, community centres, places of worship, parks and other community features, matched to Overture by distance and name.',
		resolution: 'Point (feature)',
		licence: { id: 'ODbL-1.0' },
		licenceTerms: 'Attribution and share-alike: databases derived from OpenStreetMap must be shared under the ODbL.',
		attribution: '© OpenStreetMap contributors.',
		evidenceTypes: ['directory_listing'],
		redistributable: true,
		sourceIdPrefixes: ['openstreetmap', 'osm']
	},
	{
		id: 'dfe-gias',
		name: 'Get Information about Schools (GIAS)',
		publisher: 'Department for Education',
		url: 'https://get-information-schools.service.gov.uk/',
		usedFor: 'Schools and other education settings as community assets in Around me.',
		resolution: 'Point (establishment)',
		licence: OGL,
		attribution: OGL_ATTRIBUTION,
		evidenceTypes: ['directory_listing'],
		redistributable: true,
		sourceIdPrefixes: ['dfe-gias', 'gias']
	},
	{
		id: 'nhs-ods',
		name: 'NHS Organisation Data Service (ODS)',
		publisher: 'NHS England',
		url: 'https://digital.nhs.uk/services/organisation-data-service',
		usedFor: 'GP practices, branch surgeries, pharmacies and dental practices as community assets in Around me.',
		resolution: 'Point (postcode centroid)',
		licence: OGL,
		attribution: OGL_ATTRIBUTION,
		evidenceTypes: ['directory_listing'],
		redistributable: true,
		sourceIdPrefixes: ['nhs-ods', 'ods']
	},
	{
		id: 'cqc',
		name: 'CQC registered locations',
		publisher: 'Care Quality Commission',
		url: 'https://www.cqc.org.uk/about-us/transparency/using-cqc-data',
		usedFor: 'Care homes, hospitals, hospices and community health sites as community assets in Around me.',
		resolution: 'Point (registered service location)',
		licence: OGL,
		attribution: 'Contains Care Quality Commission data licensed under the Open Government Licence v3.0.',
		evidenceTypes: ['directory_listing'],
		redistributable: true,
		sourceIdPrefixes: ['cqc']
	},
	{
		id: 'sport-england-active-places',
		name: 'Active Places',
		publisher: 'Sport England',
		url: 'https://www.activeplacespower.com/',
		usedFor: 'Sports sites as community assets in Around me.',
		resolution: 'Point (site)',
		licence: { id: 'CC-BY-4.0' },
		attribution: 'Contains Data © Sport England.',
		evidenceTypes: ['directory_listing'],
		redistributable: true,
		sourceIdPrefixes: ['sport-england', 'active-places']
	},
	{
		id: 'naptan',
		name: 'National Public Transport Access Nodes (NaPTAN)',
		publisher: 'Department for Transport',
		url: 'https://beta-naptan.dft.gov.uk/',
		usedFor: 'Bus stops and stations as community assets in Around me.',
		resolution: 'Point (stop or station)',
		licence: OGL,
		attribution: OGL_ATTRIBUTION,
		evidenceTypes: ['directory_listing'],
		redistributable: true,
		sourceIdPrefixes: ['dft-naptan', 'naptan']
	},
	{
		id: 'open-sessions',
		name: 'Open Sessions (Open Referral UK feed)',
		publisher: 'Open Sessions (opensessions.io)',
		url: 'https://opensessions.io/',
		usedFor:
			'Physical-activity sessions as service locations. Links to charities are name or website matches with a stated method, never silent merges.',
		resolution: 'Point (session venue)',
		licence: { id: 'CC-BY-4.0' },
		attribution: 'Contains data from Open Sessions (opensessions.io), licensed under CC BY 4.0.',
		evidenceTypes: ['directory_listing'],
		redistributable: true,
		sourceIdPrefixes: ['opensessions', 'open-sessions']
	},
	{
		id: '360giving-grantnav',
		name: '360Giving grants (via GrantNav)',
		publisher: '360Giving and the funders who publish to it',
		url: 'https://grantnav.threesixtygiving.org/',
		usedFor:
			'Past funders of London charities and funders two charities have in common: grant counts, totals and year ranges, deduplicated by grant identifier.',
		resolution: 'Grant recipient (registered charity)',
		licence: { id: 'CC-BY-SA-4.0' },
		licenceTerms: 'GrantNav is CC BY-SA 4.0, and each funder’s own publishing licence also applies.',
		attribution: 'Contains data from GrantNav, a 360Giving application, under CC BY-SA 4.0.',
		evidenceTypes: ['administrative_count'],
		evidenceNote: 'Only funders that publish 360Giving data are covered: no record is not evidence of no funding.',
		redistributable: true,
		sourceIdPrefixes: ['grantnav', '360giving']
	},
	{
		id: 'connected-kingston',
		name: 'Connected Kingston',
		publisher: 'Royal Borough of Kingston upon Thames',
		url: 'https://www.connectedkingston.uk/',
		usedFor: 'Internal analysis of local services only: not shown as a layer or republished.',
		resolution: 'Service (venue point where given)',
		licence: { id: 'none' },
		licenceTerms: 'Internal analysis only: no open data licence, so Place does not republish this data.',
		attribution: 'Service information from Connected Kingston, used for internal analysis only.',
		evidenceTypes: ['directory_listing'],
		redistributable: false,
		sourceIdPrefixes: ['connected-kingston']
	},
	{
		id: 'hounslow-connect',
		name: 'Hounslow Connect',
		publisher: 'London Borough of Hounslow',
		url: 'https://hounslowconnect.com/',
		usedFor: 'Internal analysis of local services only: not shown as a layer or republished.',
		resolution: 'Service (venue point where given)',
		licence: { id: 'none' },
		licenceTerms: 'Internal analysis only: no open data licence, so Place does not republish this data.',
		attribution: 'Service information from Hounslow Connect, used for internal analysis only.',
		evidenceTypes: ['directory_listing'],
		redistributable: false,
		sourceIdPrefixes: ['hounslow-connect']
	},
	{
		id: 'ohid-fingertips',
		name: 'Fingertips public health profiles',
		publisher: 'Office for Health Improvement and Disparities',
		url: 'https://fingertips.phe.org.uk/',
		usedFor: 'Selected public health need indicators.',
		resolution: 'MSOA or local authority',
		licence: OGL,
		attribution: OGL_ATTRIBUTION,
		evidenceTypes: ['administrative_count', 'modelled_estimate'],
		redistributable: true,
		sourceIdPrefixes: ['ohid', 'fingertips']
	},
	{
		id: 'dfe-explore-education-statistics',
		name: 'Explore Education Statistics',
		publisher: 'Department for Education',
		url: 'https://explore-education-statistics.service.gov.uk/',
		usedFor: 'Need indicators on special educational needs, school attendance and disadvantage.',
		resolution: 'Local authority',
		licence: OGL,
		attribution: OGL_ATTRIBUTION,
		evidenceTypes: ['administrative_count'],
		redistributable: true,
		sourceIdPrefixes: ['dfe-ees', 'explore-education-statistics']
	},
	{
		id: 'keep-it-in-the-community',
		name: 'Keep It in the Community',
		publisher: 'Power to Change',
		usedFor: 'Community-owned and listed assets of community value in Around me.',
		resolution: 'Point (asset)',
		licence: UNCHECKED,
		licenceTerms: PLANNED_LICENCE_NOTE,
		attribution: 'To be confirmed with the publisher.',
		evidenceTypes: ['directory_listing'],
		redistributable: true,
		sourceIdPrefixes: ['keep-it-in-the-community', 'kiitc']
	},
	{
		id: 'navca-members',
		name: 'NAVCA members in London',
		publisher: 'NAVCA',
		url: 'https://navca.org.uk/',
		usedFor: 'Local infrastructure organisations such as borough councils for voluntary service, as network hubs on the map.',
		resolution: 'Organisation',
		licence: UNCHECKED,
		licenceTerms: PLANNED_LICENCE_NOTE,
		attribution: 'To be confirmed with the publisher.',
		evidenceTypes: ['directory_listing'],
		redistributable: true,
		sourceIdPrefixes: ['navca']
	},
	{
		id: 'uk-community-foundations',
		name: 'Community foundations in London',
		publisher: 'UK Community Foundations',
		url: 'https://www.ukcommunityfoundations.org/',
		usedFor: 'London’s community foundations as local funders.',
		resolution: 'Organisation',
		licence: UNCHECKED,
		licenceTerms: PLANNED_LICENCE_NOTE,
		attribution: 'To be confirmed with the publisher.',
		evidenceTypes: ['directory_listing'],
		redistributable: true,
		sourceIdPrefixes: ['ukcf', 'uk-community-foundations']
	},
	{
		id: 'charitybase',
		name: 'CharityBase',
		publisher: 'CharityBase',
		url: 'https://charitybase.uk/',
		usedFor: 'Fallback for charity fields the Charity Commission extract lacks.',
		resolution: 'Charity',
		licence: UNCHECKED,
		licenceTerms: PLANNED_LICENCE_NOTE,
		attribution: 'To be confirmed with the publisher.',
		evidenceTypes: ['directory_listing'],
		redistributable: true,
		sourceIdPrefixes: ['charitybase']
	}
];

/** A provenance record and the part of Place it came from. */
export type TaggedProvenance = { usedIn: string; provenance: Provenance; layer?: string };

type ProvenanceLoader = { usedIn: string; load: (fetchFn: typeof fetch) => Promise<Provenance[]> };

/** Every real Place loader with a `provenance()`, labelled with the part of Place it feeds. */
export const PROVENANCE_LOADERS: ProvenanceLoader[] = [
	{ usedIn: 'Area names and lookups', load: geoProvenance },
	{ usedIn: 'Need indicators', load: indicatorProvenance },
	{ usedIn: 'Community assets', load: assetProvenance },
	{ usedIn: 'Service locations', load: serviceProvenance },
	{ usedIn: 'Charities', load: charityProvenance },
	{ usedIn: 'Funders', load: funderProvenance }
];

const MAP_LAYERS = 'Map layers';

/** Forget the loaders' cached files (tests, or after a data refresh). */
export function clearSourceCaches(): void {
	resetGeoCache();
	clearIndicatorCache();
	clearAssetsCache();
	clearServicesCache();
	clearCharitiesCache();
	clearFundersCache();
}

/** Published layer manifests as tagged provenance, in draw order. */
export function provenanceFromLayers(entries: LayerManifestEntry[]): TaggedProvenance[] {
	return [...entries]
		.sort((a, b) => a.order - b.order)
		.map((e) => ({ usedIn: MAP_LAYERS, provenance: e.provenance, layer: e.title }));
}

/** Provenance from published layers first, then every loader. Rejects if any loader fails. */
export async function collectProvenance(
	fetchFn: typeof fetch,
	published: LayerManifestEntry[]
): Promise<TaggedProvenance[]> {
	const lists = await Promise.all(PROVENANCE_LOADERS.map((l) => l.load(fetchFn)));
	return [
		...provenanceFromLayers(published),
		...lists.flatMap((list, i) => list.map((provenance) => ({ usedIn: PROVENANCE_LOADERS[i].usedIn, provenance })))
	];
}

/** True when `sourceId` is the prefix or starts with it followed by "-" (so "ods" never matches "odsal"). */
export function matchesPrefix(sourceId: string, prefix: string): boolean {
	return sourceId === prefix || sourceId.startsWith(`${prefix}-`);
}

function specFor(catalogue: PlaceSourceSpec[], sourceId: string): PlaceSourceSpec | undefined {
	return catalogue.find((s) => (s.sourceIdPrefixes ?? []).some((prefix) => matchesPrefix(sourceId, prefix)));
}

type Group = { records: Provenance[]; usedIn: string[]; layers: string[] };

function addToGroup(group: Group, t: TaggedProvenance) {
	if (!group.records.some((p) => p.source_id === t.provenance.source_id)) group.records.push(t.provenance);
	if (!group.usedIn.includes(t.usedIn)) group.usedIn.push(t.usedIn);
	if (t.layer && !group.layers.includes(t.layer)) group.layers.push(t.layer);
}

/** Licences across records; the URL comes from a record that names that licence alone. */
function licencesFrom(records: Provenance[]): SourceLicence[] {
	const out: SourceLicence[] = [];
	for (const p of records) {
		const ids = parseLicenceIds(p.licence);
		for (const id of ids) {
			let entry = out.find((l) => l.id === id);
			if (!entry) out.push((entry = { id }));
			if (!entry.url && ids.length === 1 && p.licence_url) entry.url = p.licence_url;
		}
	}
	return out;
}

function distinct<T>(values: T[]): T[] {
	return [...new Set(values)];
}

/** One row from a catalogue entry and its matched provenance (if any). */
function rowFromSpec(spec: PlaceSourceSpec, group: Group | undefined): PlaceSource {
	const { sourceIdPrefixes: _prefixes, workspace, licence, ...base } = spec;
	const records = group?.records ?? [];
	const status: SourceStatus = !spec.redistributable
		? 'internal'
		: records.length || workspace
			? 'live'
			: 'planned';
	const row: PlaceSource = {
		...base,
		licences: [licence],
		status,
		usedIn: workspace ? [workspace] : []
	};
	// Internal only rows never carry provenance into the page: their data is not published.
	if (!records.length || status === 'internal') return row;

	const attributions = distinct(records.map((p) => p.attribution).filter(Boolean));
	const licences = licencesFrom(records);
	return {
		...row,
		resolution: joinResolutions(records) || spec.resolution,
		licences: licences.length ? licences : [licence],
		attribution: attributions.length === 1 ? attributions[0] : spec.attribution,
		evidenceTypes: distinct(records.map((p) => p.evidence_type)),
		usedIn: distinct([...(group?.usedIn ?? []), ...(workspace ? [workspace] : [])]),
		layers: group?.layers.length ? [...group.layers] : undefined,
		provenance: [...records],
		asOf: dateRange(records)
	};
}

/** A Live row for a provenance source_id that no catalogue entry claims. */
function rowFromProvenance(group: Group): PlaceSource {
	const [p] = group.records;
	const layers = group.layers.length ? `Layers: ${group.layers.join(', ')}.` : '';
	return {
		id: p.source_id,
		name: p.title,
		publisher: p.publisher,
		url: p.source_url || undefined,
		usedFor: [`Used in ${group.usedIn.join(', ')}.`, layers].filter(Boolean).join(' '),
		resolution: joinResolutions(group.records),
		licences: licencesFrom(group.records),
		attribution: p.attribution,
		evidenceTypes: distinct(group.records.map((r) => r.evidence_type)),
		status: 'live',
		redistributable: true,
		usedIn: [...group.usedIn],
		layers: group.layers.length ? [...group.layers] : undefined,
		provenance: [...group.records],
		asOf: dateRange(group.records)
	};
}

/**
 * Build the table rows from tagged provenance. Illustrative records are ignored: made-up values are
 * not a source. Ordered Live, Internal only, Planned; catalogue order within each, with any
 * unclaimed provenance sources at the end of Live.
 */
export function buildSources(catalogue: PlaceSourceSpec[], tagged: TaggedProvenance[]): PlaceSource[] {
	const bySpec = new Map<string, Group>();
	const unclaimed = new Map<string, Group>();
	for (const t of tagged) {
		if (t.provenance.evidence_type === 'illustrative') continue;
		const spec = specFor(catalogue, t.provenance.source_id);
		const map = spec ? bySpec : unclaimed;
		const key = spec ? spec.id : t.provenance.source_id;
		let group = map.get(key);
		if (!group) map.set(key, (group = { records: [], usedIn: [], layers: [] }));
		addToGroup(group, t);
	}
	const rows = [
		...catalogue.map((spec) => rowFromSpec(spec, bySpec.get(spec.id))),
		...[...unclaimed.values()].map(rowFromProvenance)
	];
	return STATUS_ORDER.flatMap((status) => rows.filter((r) => r.status === status));
}

/** Adds the number of 360Giving publishers whose own licences apply to the GrantNav row. */
export function withPublisherCount(sources: PlaceSource[], publishers: number | null): PlaceSource[] {
	if (!publishers) return sources;
	return sources.map((s) =>
		s.id === '360giving-grantnav' && s.status === 'live'
			? {
					...s,
					licenceTerms: `GrantNav is CC BY-SA 4.0, and each of the ${publishers.toLocaleString('en-GB')} publishers in this export keeps its own licence.`
				}
			: s
	);
}

export function countByStatus(sources: PlaceSource[]): Record<SourceStatus, number> {
	const counts: Record<SourceStatus, number> = { live: 0, internal: 0, planned: 0 };
	for (const s of sources) counts[s.status]++;
	return counts;
}

export type GetPlaceSourcesOptions = {
	/** SvelteKit's `fetch` in a load function; the global `fetch` otherwise. */
	fetchFn?: typeof fetch;
	/** Published layer manifests; defaults to the registry's. */
	published?: LayerManifestEntry[];
};

/**
 * Every source behind Place, from the real loaders' provenance, the published layer manifests and
 * the curated catalogue. Rejects when a loader's provenance cannot be loaded, rather than showing a
 * Live source as Planned.
 */
export async function getPlaceSources(options: GetPlaceSourcesOptions = {}): Promise<PlaceSource[]> {
	const fetchFn = options.fetchFn ?? fetch;
	const published = options.published ?? (await import('#lib/place/registry.js')).publishedLayers;
	const [tagged, publishers] = await Promise.all([
		collectProvenance(fetchFn, published),
		// Optional detail: the table still loads if the publisher licence list does not.
		publisherLicences(fetchFn)
			.then((rows) => new Set(rows.map((r) => r.publisher)).size)
			.catch(() => null)
	]);
	return withPublisherCount(buildSources(PLACE_SOURCE_CATALOGUE, tagged), publishers);
}
