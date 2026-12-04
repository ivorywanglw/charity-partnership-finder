/**
 * Place data sources and licences.
 *
 * Two inputs are merged into one list:
 *   1. pipeline-published layer manifests (real provenance, e.g. ONS boundaries), and
 *   2. a static catalogue of the sources Place uses or plans to use, with their status.
 *
 * `getPlaceSources()` is async and typed like the future API, so a real endpoint can replace the
 * static catalogue later without touching the components. When the pipeline publishes a layer
 * whose provenance `source_id` starts with one of a catalogue entry's `sourceIdPrefixes`, that
 * entry turns Live on its own.
 */
import type { EvidenceType, Provenance } from '#lib/place/types.js';
import type { LayerManifestEntry } from '#lib/place/manifest.js';

/** Live: real data in Place today. Illustrative: the layer exists but shows made-up values. Planned: not built yet. */
export type SourceStatus = 'live' | 'illustrative' | 'planned';

export type SourceLicence = {
	/** SPDX-style id where one exists (OGL-UK-3.0, CC-BY-4.0, ODbL-1.0 ...), or 'none' / 'unstated'. */
	id: string;
	url?: string;
	/** Extra terms worth knowing, e.g. share-alike or per-publisher licences. */
	terms?: string;
};

export type PlaceSource = {
	id: string;
	name: string;
	publisher: string;
	url?: string;
	/** What Place uses it for, in plain words. */
	usedFor: string;
	/** Native resolution: the geography the data is published at. */
	resolution: string;
	licence: SourceLicence;
	/** The attribution statement to show wherever the data appears. */
	attribution: string;
	evidenceTypes: EvidenceType[];
	evidenceNote?: string;
	status: SourceStatus;
	/** False when the licence does not allow Place to republish the data (internal analysis only). */
	redistributable: boolean;
	/** Titles of published layers built from this source. */
	layers?: string[];
	/** Full provenance of the published layers, when there are any. */
	provenance?: Provenance[];
	asOf?: string;
	/** Provenance `source_id` prefixes that belong to this source; a matching published layer makes it Live. */
	sourceIdPrefixes?: string[];
};

export const STATUS_ORDER: SourceStatus[] = ['live', 'illustrative', 'planned'];

export const STATUS_LABELS: Record<SourceStatus, string> = {
	live: 'Live',
	illustrative: 'Illustrative for now',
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
	unstated: { label: 'No licence stated' }
};

/** Human label for a licence id. Unknown ids are shown as they are. */
export function licenceLabel(id: string): string {
	return LICENCES[id]?.label ?? id;
}

/** Licence link: the explicit URL if given, otherwise the standard one for that licence. */
export function licenceUrl(licence: SourceLicence): string | undefined {
	return licence.url ?? LICENCES[licence.id]?.url;
}

const RESOLUTIONS: Record<string, string> = {
	borough: 'Borough (local authority)',
	ward: 'Ward',
	msoa: 'MSOA',
	lsoa: 'LSOA (about 1,500 people)'
};

/** Human label for a resolution such as `lsoa` or `borough`. Free text passes through unchanged. */
export function resolutionLabel(resolution: string): string {
	return RESOLUTIONS[resolution] ?? resolution;
}

const MODE_LABELS: Record<string, string> = {
	around: 'Around me',
	needs: 'Needs vs provision',
	expansion: 'Expansion candidates'
};

const OGL = (url?: string): SourceLicence => ({ id: 'OGL-UK-3.0', ...(url ? { url } : {}) });
const OGL_ATTRIBUTION = 'Contains public sector information licensed under the Open Government Licence v3.0.';

/**
 * Static catalogue of the sources Place uses or plans to use. Licences are as recorded in the Place
 * plan and on the publishers' pages (checked 2026-12-04). Check each one again before its layer is
 * published. Status reflects the Place frontend today: most layers still show illustrative values.
 */
export const PLACE_SOURCE_CATALOGUE: PlaceSource[] = [
	{
		id: 'opencharities',
		name: 'OpenCharities',
		publisher: 'OpenCharities (opencharities.uk)',
		url: 'https://opencharities.uk/data',
		usedFor:
			'Charity profiles, income and registered addresses already used by the workspace. On the map these points are labelled "Registered address, not a service location".',
		resolution: 'Charity (registered address point)',
		licence: {
			id: 'unstated',
			terms: 'OpenCharities states no licence. The England and Wales register data it republishes is Charity Commission data under the Open Government Licence v3.0.'
		},
		attribution: 'Charity data via OpenCharities, from the Charity Commission for England and Wales register.',
		evidenceTypes: ['registered_address', 'directory_listing'],
		status: 'live',
		redistributable: true,
		sourceIdPrefixes: ['opencharities']
	},
	{
		id: 'charity-commission',
		name: 'Charity Commission register',
		publisher: 'Charity Commission for England and Wales',
		url: 'https://register-of-charities.charitycommission.gov.uk/en/register/full-register-download',
		usedFor:
			'Declared areas of operation and shared-trustee counts between charities (counts only: no trustee names or IDs leave the pipeline). Fallback for register fields OpenCharities lacks.',
		resolution: 'Charity; declared areas of operation at borough level or wider',
		licence: OGL(),
		attribution: OGL_ATTRIBUTION,
		evidenceTypes: ['administrative_count', 'registered_address'],
		evidenceNote: 'Areas of operation are self-declared by each charity.',
		status: 'illustrative',
		redistributable: true,
		sourceIdPrefixes: ['charity-commission', 'ccew']
	},
	{
		id: 'uk-cat',
		name: 'UK Charity Activity Tags (UK-CAT)',
		publisher: 'UK Charity Classification project (charityclassification.org.uk)',
		url: 'https://charityclassification.org.uk/',
		usedFor:
			'Activity tags for charities: filtering by activity and deciding which charities count as relevant provision for a need indicator.',
		resolution: 'Charity',
		licence: { id: 'CC-BY-4.0' },
		attribution: 'UK Charity Activity Tags, charityclassification.org.uk, licensed under CC BY 4.0.',
		evidenceTypes: ['modelled_estimate'],
		evidenceNote: 'Tags are assigned by keyword rules applied to charity text, so some will be wrong.',
		status: 'planned',
		redistributable: true,
		sourceIdPrefixes: ['uk-cat', 'ukcat']
	},
	{
		id: 'overture-places',
		name: 'Overture Maps Places',
		publisher: 'Overture Maps Foundation',
		url: 'https://docs.overturemaps.org/attribution/',
		usedFor:
			'Primary source of community assets in Around me (libraries, community centres, places of worship and other local places).',
		resolution: 'Point (place location)',
		licence: { id: 'CDLA-Permissive-2.0' },
		attribution: '© Overture Maps Foundation. Credit the upstream sources listed for each place.',
		evidenceTypes: ['directory_listing'],
		status: 'illustrative',
		redistributable: true,
		sourceIdPrefixes: ['overture']
	},
	{
		id: 'openstreetmap',
		name: 'OpenStreetMap',
		publisher: 'OpenStreetMap contributors',
		url: 'https://www.openstreetmap.org/copyright',
		usedFor:
			'Supplements Overture for libraries, community centres, places of worship and public spaces, matched to Overture by distance and name.',
		resolution: 'Point (mapped feature)',
		licence: {
			id: 'ODbL-1.0',
			url: 'https://www.openstreetmap.org/copyright',
			terms: 'Attribution and share-alike: databases derived from OpenStreetMap must be shared under the ODbL.'
		},
		attribution: '© OpenStreetMap contributors.',
		evidenceTypes: ['directory_listing'],
		status: 'illustrative',
		redistributable: true,
		sourceIdPrefixes: ['osm', 'openstreetmap']
	},
	{
		id: 'dfe-gias',
		name: 'Get Information about Schools (GIAS)',
		publisher: 'Department for Education',
		url: 'https://get-information-schools.service.gov.uk/',
		usedFor: 'Schools as community assets in Around me.',
		resolution: 'Point (school address)',
		licence: OGL(),
		attribution: OGL_ATTRIBUTION,
		evidenceTypes: ['directory_listing'],
		status: 'illustrative',
		redistributable: true,
		sourceIdPrefixes: ['dfe-gias', 'gias']
	},
	{
		id: 'nhs-ods',
		name: 'NHS Organisation Data Service (ODS)',
		publisher: 'NHS England',
		url: 'https://digital.nhs.uk/services/organisation-data-service',
		usedFor: 'GP practices, pharmacies and other health sites as community assets in Around me.',
		resolution: 'Point (site address)',
		licence: OGL(),
		attribution: OGL_ATTRIBUTION,
		evidenceTypes: ['directory_listing'],
		status: 'illustrative',
		redistributable: true,
		sourceIdPrefixes: ['nhs-ods', 'ods']
	},
	{
		id: 'naptan',
		name: 'National Public Transport Access Nodes (NaPTAN)',
		publisher: 'Department for Transport',
		url: 'https://beta-naptan.dft.gov.uk/',
		usedFor: 'Bus stops and stations as community assets in Around me.',
		resolution: 'Point (stop or station)',
		licence: OGL(),
		attribution: OGL_ATTRIBUTION,
		evidenceTypes: ['directory_listing'],
		status: 'illustrative',
		redistributable: true,
		sourceIdPrefixes: ['naptan', 'dft-naptan']
	},
	{
		id: 'sport-england-active-places',
		name: 'Active Places',
		publisher: 'Sport England',
		url: 'https://www.activeplacespower.com/',
		usedFor: 'Sports facilities as community assets in Around me.',
		resolution: 'Point (facility site)',
		licence: { id: 'CC-BY-4.0' },
		attribution: 'Contains Data © Sport England.',
		evidenceTypes: ['directory_listing'],
		status: 'illustrative',
		redistributable: true,
		sourceIdPrefixes: ['sport-england', 'active-places']
	},
	{
		id: 'cqc',
		name: 'CQC registered locations',
		publisher: 'Care Quality Commission',
		url: 'https://www.cqc.org.uk/about-us/transparency/using-cqc-data',
		usedFor: 'Registered care services as a service-provision layer, held in the Open Referral UK service format.',
		resolution: 'Point (registered care location)',
		licence: OGL(),
		attribution: OGL_ATTRIBUTION,
		evidenceTypes: ['directory_listing'],
		status: 'planned',
		redistributable: true,
		sourceIdPrefixes: ['cqc']
	},
	{
		id: 'open-sessions',
		name: 'Open Sessions (Open Referral UK feed)',
		publisher: 'London Sport (Open Sessions)',
		url: 'https://opensessions.io/',
		usedFor:
			'Physical-activity sessions as service locations. Links to charities are name or website matches with a stated confidence, never silent merges.',
		resolution: 'Point (session venue)',
		licence: { id: 'CC-BY-4.0' },
		attribution: 'Contains data from Open Sessions (London Sport), licensed under CC BY 4.0.',
		evidenceTypes: ['directory_listing'],
		status: 'illustrative',
		redistributable: true,
		sourceIdPrefixes: ['open-sessions', 'opensessions']
	},
	{
		id: 'connected-kingston',
		name: 'Connected Kingston',
		publisher: 'Royal Borough of Kingston upon Thames',
		url: 'https://www.connectedkingston.uk/',
		usedFor: 'Local services in Kingston for borough provision counts. Internal analysis only: not shown as a layer or republished.',
		resolution: 'Service (venue point where given)',
		licence: {
			id: 'none',
			terms: 'Internal analysis only: no open data licence, so Place does not republish this data.'
		},
		attribution: 'Service information from Connected Kingston, used for internal analysis only.',
		evidenceTypes: ['directory_listing'],
		status: 'planned',
		redistributable: false,
		sourceIdPrefixes: ['connected-kingston']
	},
	{
		id: 'hounslow-connect',
		name: 'Hounslow Connect',
		publisher: 'London Borough of Hounslow',
		url: 'https://hounslowconnect.com/',
		usedFor: 'Local services in Hounslow for borough provision counts. Internal analysis only: not shown as a layer or republished.',
		resolution: 'Service (venue point where given)',
		licence: {
			id: 'none',
			terms: 'Internal analysis only: no open data licence, so Place does not republish this data.'
		},
		attribution: 'Service information from Hounslow Connect, used for internal analysis only.',
		evidenceTypes: ['directory_listing'],
		status: 'planned',
		redistributable: false,
		sourceIdPrefixes: ['hounslow-connect']
	},
	{
		id: 'census-2021-nomis',
		name: 'Census 2021 (via Nomis)',
		publisher: 'Office for National Statistics',
		url: 'https://www.nomisweb.co.uk/sources/census_2021',
		usedFor:
			'Need indicators such as people aged 65+, bad health, disability, unpaid care, no car, social renting, unemployment, no qualifications and main language not English.',
		resolution: resolutionLabel('lsoa'),
		licence: OGL(),
		attribution: 'Source: Office for National Statistics licensed under the Open Government Licence v.3.0.',
		evidenceTypes: ['survey_estimate'],
		evidenceNote: 'Census counts, adjusted for non-response; shown with numerator and denominator.',
		status: 'illustrative',
		redistributable: true,
		sourceIdPrefixes: ['ons-census', 'census-2021', 'nomis']
	},
	{
		id: 'imd-2025',
		name: 'English Indices of Deprivation 2025 (IMD)',
		publisher: 'Ministry of Housing, Communities and Local Government',
		url: 'https://www.gov.uk/government/statistics/english-indices-of-deprivation-2025',
		usedFor:
			'Context layer only, labelled as a composite index with a link to its method. Place does not build its own scores from it.',
		resolution: resolutionLabel('lsoa'),
		licence: OGL(),
		attribution: OGL_ATTRIBUTION,
		evidenceTypes: ['composite_index'],
		status: 'illustrative',
		redistributable: true,
		sourceIdPrefixes: ['imd', 'mhclg-imd']
	},
	{
		id: 'desnz-fuel-poverty',
		name: 'Sub-regional fuel poverty statistics',
		publisher: 'Department for Energy Security and Net Zero',
		url: 'https://www.gov.uk/government/collections/fuel-poverty-sub-regional-statistics',
		usedFor: 'Need indicator: households in fuel poverty.',
		resolution: resolutionLabel('lsoa'),
		licence: OGL(),
		attribution: OGL_ATTRIBUTION,
		evidenceTypes: ['modelled_estimate'],
		status: 'illustrative',
		redistributable: true,
		sourceIdPrefixes: ['desnz', 'fuel-poverty']
	},
	{
		id: 'dwp-cilif',
		name: 'Children in Low Income Families: local area statistics',
		publisher: 'Department for Work and Pensions',
		url: 'https://www.gov.uk/government/collections/children-in-low-income-families-local-area-statistics',
		usedFor: 'Need indicator: children living in low income families.',
		resolution: 'Ward and local authority',
		licence: OGL(),
		attribution: OGL_ATTRIBUTION,
		evidenceTypes: ['administrative_count'],
		evidenceNote: 'Built from benefit and tax records, calibrated to national survey totals.',
		status: 'illustrative',
		redistributable: true,
		sourceIdPrefixes: ['dwp-cilif', 'dwp-children']
	},
	{
		id: 'mhclg-homelessness',
		name: 'Statutory homelessness and temporary accommodation',
		publisher: 'Ministry of Housing, Communities and Local Government',
		url: 'https://www.gov.uk/government/collections/homelessness-statistics',
		usedFor: 'Need indicators: households owed a homelessness duty and households in temporary accommodation.',
		resolution: 'Local authority',
		licence: OGL(),
		attribution: OGL_ATTRIBUTION,
		evidenceTypes: ['administrative_count'],
		status: 'illustrative',
		redistributable: true,
		sourceIdPrefixes: ['mhclg-homelessness', 'homelessness']
	},
	{
		id: '360giving-grantnav',
		name: '360Giving grants (via GrantNav)',
		publisher: '360Giving and the funders who publish to it',
		url: 'https://grantnav.threesixtygiving.org/',
		usedFor:
			'Grants to London charities and common funders in the network view (counts, totals and year ranges, deduplicated by grant identifier).',
		resolution: 'Grant (recipient organisation)',
		licence: {
			id: 'CC-BY-SA-4.0',
			terms: 'GrantNav is CC BY-SA 4.0; each funder also publishes under its own licence, which is checked per publisher.'
		},
		attribution: 'Contains data from 360Giving publishers via GrantNav. See each publisher for its licence.',
		evidenceTypes: ['administrative_count'],
		evidenceNote: 'Records as published by each funder; coverage varies by funder.',
		status: 'illustrative',
		redistributable: true,
		sourceIdPrefixes: ['360giving', 'grantnav']
	}
];

function describeLayerUse(entries: LayerManifestEntry[]): string {
	const titles = entries.map((e) => e.title).join(', ');
	const modes = [...new Set(entries.flatMap((e) => e.modes))].map((m) => MODE_LABELS[m] ?? m);
	const kind = entries.every((e) => e.schema === 'area-boundaries') ? 'Boundary layer' : 'Map layer';
	return modes.length ? `${kind}: ${titles}. Shown in ${modes.join(', ')}.` : `${kind}: ${titles}.`;
}

/** One row per distinct provenance `source_id` among the published layers. */
export function sourcesFromPublishedLayers(entries: LayerManifestEntry[]): PlaceSource[] {
	const groups = new Map<string, LayerManifestEntry[]>();
	for (const entry of [...entries].sort((a, b) => a.order - b.order)) {
		const key = entry.provenance.source_id;
		groups.set(key, [...(groups.get(key) ?? []), entry]);
	}
	return [...groups.values()].map((group) => {
		const p = group[0].provenance;
		return {
			id: p.source_id,
			name: p.title,
			publisher: p.publisher,
			url: p.source_url || undefined,
			usedFor: describeLayerUse(group),
			resolution: resolutionLabel(p.resolution),
			licence: { id: p.licence, ...(p.licence_url ? { url: p.licence_url } : {}) },
			attribution: p.attribution,
			evidenceTypes: [p.evidence_type],
			status: p.evidence_type === 'illustrative' ? 'illustrative' : 'live',
			redistributable: true,
			layers: group.map((e) => e.title),
			provenance: [p],
			asOf: p.as_of
		} satisfies PlaceSource;
	});
}

const matches = (source: PlaceSource, sourceId: string) =>
	(source.sourceIdPrefixes ?? []).some((prefix) => sourceId === prefix || sourceId.startsWith(`${prefix}-`));

/**
 * Merge published layers into the catalogue. A published source that matches a catalogue entry
 * upgrades that entry to Live (keeping its curated wording); unmatched published sources are added
 * as their own rows. The result is ordered Live, Illustrative for now, Planned, keeping the given
 * order within each group (published-only rows first).
 */
export function mergeSources(catalogue: PlaceSource[], published: PlaceSource[]): PlaceSource[] {
	const merged = catalogue.map((s) => ({ ...s }));
	const extra: PlaceSource[] = [];
	for (const pub of published) {
		const target = merged.find((s) => matches(s, pub.id));
		if (!target) {
			extra.push(pub);
			continue;
		}
		if (pub.status === 'live') target.status = 'live';
		target.layers = [...(target.layers ?? []), ...(pub.layers ?? [])];
		target.provenance = [...(target.provenance ?? []), ...(pub.provenance ?? [])];
		target.asOf = pub.asOf ?? target.asOf;
	}
	const all = [...extra, ...merged];
	return STATUS_ORDER.flatMap((status) => all.filter((s) => s.status === status));
}

export function countByStatus(sources: PlaceSource[]): Record<SourceStatus, number> {
	const counts: Record<SourceStatus, number> = { live: 0, illustrative: 0, planned: 0 };
	for (const s of sources) counts[s.status]++;
	return counts;
}

/**
 * Every source behind Place, merged from published layer manifests and the static catalogue.
 * Shaped like the future API (`GET /api/place/sources`). Pass `published` to skip the registry.
 */
export async function getPlaceSources(published?: LayerManifestEntry[]): Promise<PlaceSource[]> {
	const entries = published ?? (await import('#lib/place/registry.js')).publishedLayers;
	return mergeSources(PLACE_SOURCE_CATALOGUE, sourcesFromPublishedLayers(entries));
}
