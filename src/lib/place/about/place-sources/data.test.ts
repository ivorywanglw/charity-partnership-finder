import { beforeEach, describe, expect, it } from 'vitest';
import type { LayerManifestEntry } from '../../manifest.js';
import type { Provenance } from '../../types.js';
import {
	PLACE_SOURCE_CATALOGUE,
	STATUS_ORDER,
	buildSources,
	clearSourceCaches,
	countByStatus,
	getPlaceSources,
	licenceLabel,
	licenceUrl,
	matchesPrefix,
	parseLicenceIds,
	resolutionLabel,
	type PlaceSource
} from './data.js';

const OGL_URL = 'https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/';

/** A provenance record in the exported shape, with only what a test cares about overridden. */
const prov = (source_id: string, overrides: Partial<Provenance> = {}): Provenance => ({
	source_id,
	title: `Title of ${source_id}`,
	publisher: `Publisher of ${source_id}`,
	source_url: `https://example.org/${source_id}`,
	licence: 'OGL-UK-3.0',
	licence_url: OGL_URL,
	attribution: `Attribution for ${source_id}`,
	retrieved_at: '2026-12-04',
	as_of: '2026-12-04',
	resolution: 'borough',
	evidence_type: 'administrative_count',
	...overrides
});

const LAD = prov('ons-lad-2021-bgc', {
	publisher: 'Office for National Statistics (Open Geography Portal)',
	as_of: '2025-08-11',
	evidence_type: 'reference_geography',
	attribution: 'Source: Office for National Statistics licensed under the Open Government Licence v.3.0.'
});

const layer = (title: string, provenance: Provenance, order = 10): LayerManifestEntry =>
	({
		id: title.toLowerCase().replace(/\s+/g, '-'),
		title,
		kind: 'polygon',
		schema: 'area-boundaries',
		url: `/place/layers/${title}.geojson`,
		bytes: 1,
		sha256: 'x',
		feature_count: 1,
		public: true,
		order,
		default_visible: false,
		min_zoom: 0,
		max_zoom: 18,
		modes: ['around'],
		feature_id_property: 'code',
		label_property: 'name',
		style: {},
		legend: [],
		provenance
	}) as LayerManifestEntry;

/** Tiny fixtures at the real loader URLs. Never the real static files. */
const FILES: Record<string, unknown> = {
	'/place/data/geo/provenance.json': [
		LAD,
		prov('ons-wd-2026-bgc', { resolution: 'ward', as_of: '2026-05', evidence_type: 'reference_geography', attribution: LAD.attribution })
	],
	'/place/data/indicators/provenance.json': [
		prov('ons-census21-ts007', {
			resolution: 'MSOA 2021; local authority (LTLA 2021)',
			as_of: '2022-12-13',
			evidence_type: 'survey_estimate',
			attribution: 'Source: ONS, Census 2021, via Nomis.'
		}),
		prov('ons-census21-ts037', {
			resolution: 'LSOA 2021',
			as_of: '2023-01-19',
			evidence_type: 'survey_estimate',
			attribution: 'Source: ONS, Census 2021, via Nomis.'
		}),
		prov('mhclg-iod2025-lsoa', { resolution: 'LSOA 2021', evidence_type: 'composite_index' })
	],
	'/place/data/assets/provenance.json': [
		prov('openstreetmap', {
			licence: 'ODbL-1.0',
			licence_url: 'https://opendatacommons.org/licenses/odbl/1-0/',
			resolution: 'point (feature centroid)',
			evidence_type: 'directory_listing'
		}),
		prov('sport-england-active-places', {
			licence: 'CC-BY-4.0',
			licence_url: 'https://www.activeplacespower.com/pages/license',
			evidence_type: 'directory_listing'
		}),
		{ ...LAD, attribution: 'A different wording of the ONS attribution.' }
	],
	'/place/data/services/provenance.json': [
		prov('opensessions-oruk', { licence: 'CC-BY-4.0', resolution: 'point (session venue)', evidence_type: 'directory_listing' }),
		LAD
	],
	'/place/data/charities/provenance.json': [
		prov('ccew-register-2026-12-04', { resolution: 'charity', evidence_type: 'directory_listing' }),
		prov('ccew-registered-address-postcodes-io-2026-12-04', {
			resolution: 'postcode centroid',
			evidence_type: 'registered_address'
		}),
		prov('ukcat-ab48ff3a', { licence: 'CC-BY-4.0', resolution: 'charity', evidence_type: 'modelled_estimate' }),
		prov('place-charities-provision-2026-12-04', { licence: 'OGL-UK-3.0; CC-BY-4.0' }),
		prov('brand-new-source-2026', { title: 'A source no catalogue entry claims' }),
		prov('illustrative', { evidence_type: 'illustrative', licence: 'n/a' }),
		// Must never turn an internal-only source Live or carry its records into the page.
		prov('connected-kingston-2026-12-04', { evidence_type: 'directory_listing' })
	],
	'/place/data/funders/provenance.json': [
		prov('grantnav-london', {
			licence: 'CC BY-SA 4.0 (GrantNav); original publisher licences retained per publisher',
			licence_url: 'https://creativecommons.org/licenses/by-sa/4.0/',
			resolution: 'organisation (registered charity, GB-CHC id)'
		}),
		prov('ccew-london-charities', { licence: 'OGL v3.0', resolution: 'organisation (registered main charity)' })
	],
	'/place/data/funders/licences.json': {
		columns: ['publisher', 'licence_url', 'awards', 'funder_ids'],
		rows: [
			['Funder A', 'https://creativecommons.org/licenses/by/4.0/', 3, ['GB-CHC-1']],
			['Funder A', 'https://creativecommons.org/licenses/by-sa/4.0/', 1, ['GB-CHC-1']],
			['Funder B', 'https://creativecommons.org/licenses/by/4.0/', 2, ['GB-CHC-2']]
		]
	}
};

const fakeFetch = (files: Record<string, unknown>, calls: string[] = []) =>
	(async (input: RequestInfo | URL) => {
		const url = String(input);
		calls.push(url);
		if (!(url in files)) return new Response('not found', { status: 404 });
		return new Response(JSON.stringify(files[url]), { status: 200, headers: { 'content-type': 'application/json' } });
	}) as typeof fetch;

const WARDS = prov('ons-wd-2026-bgc', {
	resolution: 'ward',
	as_of: '2026-05',
	evidence_type: 'reference_geography',
	attribution: LAD.attribution
});
// Out of draw order on purpose: rows list layers in draw order.
const PUBLISHED = [layer('Wards (May 2026)', WARDS, 14), layer('London boroughs', LAD, 10)];

const load = (files = FILES) => getPlaceSources({ fetchFn: fakeFetch(files), published: PUBLISHED });
const byId = (sources: PlaceSource[], id: string) => {
	const s = sources.find((x) => x.id === id);
	if (!s) throw new Error(`no row ${id}`);
	return s;
};

beforeEach(() => clearSourceCaches());

describe('getPlaceSources', () => {
	it('fetches only the small provenance and licence files, never the data files', async () => {
		const calls: string[] = [];
		await getPlaceSources({ fetchFn: fakeFetch(FILES, calls), published: PUBLISHED });
		expect([...calls].sort()).toEqual(Object.keys(FILES).sort());
	});

	it('marks catalogue sources with exported provenance Live and fills them from that provenance', async () => {
		const sources = await load();
		const census = byId(sources, 'census-2021');
		expect(census.status).toBe('live');
		expect(census.provenance?.map((p) => p.source_id)).toEqual(['ons-census21-ts007', 'ons-census21-ts037']);
		expect(census.resolution).toBe('MSOA 2021; Local authority (LTLA 2021); LSOA 2021');
		expect(census.asOf).toBe('2022-12-13 to 2023-01-19');
		expect(census.attribution).toBe('Source: ONS, Census 2021, via Nomis.');
		expect(census.evidenceTypes).toEqual(['survey_estimate']);
		expect(census.usedIn).toEqual(['Need indicators']);
		expect(census.licences).toEqual([{ id: 'OGL-UK-3.0', url: OGL_URL }]);

		const sport = byId(sources, 'sport-england-active-places');
		expect(sport.licences).toEqual([{ id: 'CC-BY-4.0', url: 'https://www.activeplacespower.com/pages/license' }]);
		expect(sport.usedIn).toEqual(['Community assets']);
		expect(byId(sources, 'open-sessions').usedIn).toEqual(['Service locations']);
		expect(byId(sources, 'imd-2025').evidenceTypes).toEqual(['composite_index']);
	});

	it('merges one source_id seen by several loaders and layers into one record, listing every use', async () => {
		const ons = byId(await load(), 'ons-geography');
		expect(ons.status).toBe('live');
		expect(ons.provenance?.map((p) => p.source_id)).toEqual(['ons-lad-2021-bgc', 'ons-wd-2026-bgc']);
		expect(ons.layers).toEqual(['London boroughs', 'Wards (May 2026)']);
		expect(ons.usedIn).toEqual(['Map layers', 'Area names and lookups', 'Community assets', 'Service locations']);
		expect(ons.resolution).toBe('Borough (local authority); Ward');
		expect(ons.asOf).toBe('2025-08-11 to 2026-05');
		// The first record of each source_id wins: here the published layer's.
		expect(ons.attribution).toBe(LAD.attribution);
	});

	it('falls back to the curated attribution when the records disagree', async () => {
		const published = [layer('London boroughs', LAD), layer('Wards', { ...WARDS, attribution: 'Another statement' })];
		const ons = byId(await getPlaceSources({ fetchFn: fakeFetch(FILES), published }), 'ons-geography');
		expect(ons.attribution).toBe(PLACE_SOURCE_CATALOGUE.find((s) => s.id === 'ons-geography')?.attribution);
	});

	it('normalises free-text and combined licence fields', async () => {
		const sources = await load();
		const grants = byId(sources, '360giving-grantnav');
		expect(grants.licences).toEqual([{ id: 'CC-BY-SA-4.0', url: 'https://creativecommons.org/licenses/by-sa/4.0/' }]);
		expect(grants.licenceTerms).toBe(
			'GrantNav is CC BY-SA 4.0, and each of the 2 publishers in this export keeps its own licence.'
		);
		expect(byId(sources, 'place-charities-provision').licences).toEqual([{ id: 'OGL-UK-3.0' }, { id: 'CC-BY-4.0' }]);
		const ccew = byId(sources, 'charity-commission');
		expect(ccew.licences.map((l) => l.id)).toEqual(['OGL-UK-3.0']);
		expect(ccew.usedIn).toEqual(['Charities', 'Funders']);
	});

	it('still loads when the publisher licence list is missing', async () => {
		const { ['/place/data/funders/licences.json']: _dropped, ...files } = FILES;
		const grants = byId(await load(files), '360giving-grantnav');
		expect(grants.status).toBe('live');
		expect(grants.licenceTerms).toMatch(/each funder’s own publishing licence also applies/);
	});

	it('rejects when a loader’s provenance cannot be loaded, rather than showing Live sources as Planned', async () => {
		const { ['/place/data/assets/provenance.json']: _dropped, ...files } = FILES;
		await expect(load(files)).rejects.toThrow();
	});

	it('keeps Connected Kingston and Hounslow Connect Internal only, without provenance, whatever is exported', async () => {
		const sources = await load();
		for (const id of ['connected-kingston', 'hounslow-connect']) {
			const s = byId(sources, id);
			expect(s.status, id).toBe('internal');
			expect(s.redistributable, id).toBe(false);
			expect(s.provenance, id).toBeUndefined();
			expect(s.licences, id).toEqual([{ id: 'none' }]);
		}
		expect(sources.filter((s) => s.status === 'internal').map((s) => s.id)).toEqual([
			'connected-kingston',
			'hounslow-connect'
		]);
		expect(JSON.stringify(sources)).not.toContain('connected-kingston-2026-12-04');
	});

	it('marks sources with nothing exported Planned, and OpenCharities Live as workspace data', async () => {
		const sources = await load();
		for (const id of ['ohid-fingertips', 'dfe-explore-education-statistics', 'charitybase']) {
			expect(byId(sources, id).status, id).toBe('planned');
			expect(byId(sources, id).provenance, id).toBeUndefined();
		}
		const oc = byId(sources, 'opencharities');
		expect(oc.status).toBe('live');
		expect(oc.usedIn).toEqual(['Workspace (fetched live)']);
	});

	it('gives unclaimed provenance its own Live row and ignores illustrative records', async () => {
		const sources = await load();
		const extra = byId(sources, 'brand-new-source-2026');
		expect(extra.status).toBe('live');
		expect(extra.name).toBe('A source no catalogue entry claims');
		expect(extra.usedFor).toBe('Used in Charities.');
		expect(sources.some((s) => s.id === 'illustrative')).toBe(false);
		expect(sources.flatMap((s) => s.provenance ?? []).some((p) => p.evidence_type === 'illustrative')).toBe(false);
		const live = sources.filter((s) => s.status === 'live');
		expect(live[live.length - 1].id).toBe('brand-new-source-2026');
	});

	it('orders Live, Internal only, Planned and counts each', async () => {
		const sources = await load();
		const rank = Object.fromEntries(STATUS_ORDER.map((s, i) => [s, i]));
		const order = sources.map((s) => rank[s.status]);
		expect(order).toEqual([...order].sort((a, b) => a - b));
		const counts = countByStatus(sources);
		expect(counts.live + counts.internal + counts.planned).toBe(sources.length);
		expect(counts.internal).toBe(2);
		expect(sources).toHaveLength(PLACE_SOURCE_CATALOGUE.length + 1);
	});

	it('reads the published layer manifests from the registry by default', async () => {
		const sources = await getPlaceSources({ fetchFn: fakeFetch(FILES) });
		const ons = byId(sources, 'ons-geography');
		expect(ons.layers).toContain('London boroughs');
		expect(ons.usedIn[0]).toBe('Map layers');
	});
});

describe('buildSources', () => {
	it('does not mutate the catalogue', () => {
		const before = JSON.stringify(PLACE_SOURCE_CATALOGUE);
		buildSources(PLACE_SOURCE_CATALOGUE, [{ usedIn: 'Need indicators', provenance: prov('imd-2025') }]);
		expect(JSON.stringify(PLACE_SOURCE_CATALOGUE)).toBe(before);
	});

	it('does not match a prefix inside another word', () => {
		const rows = buildSources(PLACE_SOURCE_CATALOGUE, [{ usedIn: 'Community assets', provenance: prov('odsal-stadium') }]);
		expect(rows.find((s) => s.id === 'nhs-ods')?.status).toBe('planned');
		expect(rows.find((s) => s.id === 'odsal-stadium')?.status).toBe('live');
	});
});

describe('catalogue', () => {
	const spec = Object.fromEntries(PLACE_SOURCE_CATALOGUE.map((s) => [s.id, s]));

	it('has unique ids and a licence, attribution, use and resolution for every source', () => {
		expect(new Set(PLACE_SOURCE_CATALOGUE.map((s) => s.id)).size).toBe(PLACE_SOURCE_CATALOGUE.length);
		for (const s of PLACE_SOURCE_CATALOGUE) {
			expect(s.licence.id, s.id).toBeTruthy();
			expect(s.attribution, s.id).toBeTruthy();
			expect(s.usedFor, s.id).toBeTruthy();
			expect(s.resolution, s.id).toBeTruthy();
			expect(s.evidenceTypes.length, s.id).toBeGreaterThan(0);
		}
	});

	it('labels registered addresses, keeps trustees to counts and uses "worth investigating further"', () => {
		expect(spec['charity-commission'].usedFor).toContain('"Registered address, not a service location"');
		expect(spec['charity-commission'].usedFor).toMatch(/counts only: no trustee names or IDs/i);
		expect(spec.opencharities.usedFor).toContain('"Registered address, not a service location"');
		expect(spec['place-charities-provision'].evidenceNote).toContain('worth investigating further');
	});

	it('never promises scores, rankings or "unmet need"', () => {
		const text = JSON.stringify(PLACE_SOURCE_CATALOGUE).toLowerCase();
		expect(text).not.toContain('unmet need');
		expect(text).not.toMatch(/\bscore[sd]?\b(?! or rankings of its own)/);
		expect(spec['imd-2025'].evidenceTypes).toEqual(['composite_index']);
	});

	it('records the licences the Place plan requires', () => {
		expect(spec['overture-places'].licence.id).toBe('CDLA-Permissive-2.0');
		expect(spec.openstreetmap.licence.id).toBe('ODbL-1.0');
		expect(spec.openstreetmap.licenceTerms).toMatch(/share-alike/i);
		expect(spec['360giving-grantnav'].licence.id).toBe('CC-BY-SA-4.0');
		for (const id of ['connected-kingston', 'hounslow-connect']) {
			expect(spec[id].redistributable, id).toBe(false);
			expect(spec[id].licenceTerms, id).toMatch(/internal analysis only/i);
		}
	});
});

describe('helpers', () => {
	it('parses licence ids from provenance licence fields', () => {
		expect(parseLicenceIds('OGL-UK-3.0')).toEqual(['OGL-UK-3.0']);
		expect(parseLicenceIds('OGL v3.0')).toEqual(['OGL-UK-3.0']);
		expect(parseLicenceIds('OGL-UK-3.0; CC-BY-4.0')).toEqual(['OGL-UK-3.0', 'CC-BY-4.0']);
		expect(parseLicenceIds('CC BY-SA 4.0 (GrantNav); original publisher licences retained per publisher')).toEqual([
			'CC-BY-SA-4.0'
		]);
		expect(parseLicenceIds('n/a')).toEqual([]);
		expect(parseLicenceIds('Apache-2.0')).toEqual(['Apache-2.0']);
	});

	it('matches source_id prefixes on whole words', () => {
		expect(matchesPrefix('ons-census21-ts007', 'ons-census21')).toBe(true);
		expect(matchesPrefix('cqc', 'cqc')).toBe(true);
		expect(matchesPrefix('odsal-stadium', 'ods')).toBe(false);
	});

	it('labels licences, resolutions and finds licence links', () => {
		expect(licenceLabel('OGL-UK-3.0')).toBe('Open Government Licence v3.0');
		expect(licenceLabel('unchecked')).toBe('Licence not yet checked');
		expect(licenceLabel('Something-Else')).toBe('Something-Else');
		expect(licenceUrl({ id: 'CC-BY-4.0' })).toBe('https://creativecommons.org/licenses/by/4.0/');
		expect(licenceUrl({ id: 'ODbL-1.0', url: 'https://www.openstreetmap.org/copyright' })).toBe(
			'https://www.openstreetmap.org/copyright'
		);
		expect(licenceUrl({ id: 'none' })).toBeUndefined();
		expect(resolutionLabel('lsoa')).toBe('LSOA (about 1,500 people)');
		expect(resolutionLabel(' LSOA 2021 ')).toBe('LSOA 2021');
	});
});
