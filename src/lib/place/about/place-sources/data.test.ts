import { describe, expect, it } from 'vitest';
import type { LayerManifestEntry } from '../../manifest.js';
import boroughs from '../../published/layers/london-boroughs-2021.json';
import lsoas from '../../published/layers/london-lsoa-2021.json';
import {
	PLACE_SOURCE_CATALOGUE,
	countByStatus,
	getPlaceSources,
	licenceLabel,
	licenceUrl,
	mergeSources,
	sourcesFromPublishedLayers,
	type PlaceSource
} from './data.js';

const published = [lsoas, boroughs] as LayerManifestEntry[];

const fakeLayer = (sourceId: string, overrides: Partial<LayerManifestEntry> = {}): LayerManifestEntry => ({
	...(boroughs as LayerManifestEntry),
	id: `layer-${sourceId}`,
	title: `Layer from ${sourceId}`,
	schema: 'indicator',
	modes: ['needs'],
	provenance: { ...(boroughs as LayerManifestEntry).provenance, source_id: sourceId, title: sourceId },
	...overrides
});

describe('sourcesFromPublishedLayers', () => {
	it('turns the real ONS boundary manifests into Live rows with their provenance', () => {
		const rows = sourcesFromPublishedLayers(published);
		expect(rows.map((r) => r.id)).toEqual(['ons-lad-2021-bgc', 'ons-lsoa-2021-from-oa-bgc-v2']);
		const [lad] = rows;
		expect(lad.status).toBe('live');
		expect(lad.publisher).toBe('Office for National Statistics (Open Geography Portal)');
		expect(lad.licence.id).toBe('OGL-UK-3.0');
		expect(lad.evidenceTypes).toEqual(['reference_geography']);
		expect(lad.resolution).toBe('Borough (local authority)');
		expect(lad.layers).toEqual(['London boroughs']);
		expect(lad.provenance?.[0].source_id).toBe('ons-lad-2021-bgc');
		expect(lad.usedFor).toContain('Boundary layer');
		expect(lad.usedFor).toContain('Around me, Needs vs provision, Expansion candidates');
	});

	it('groups layers that share a source into one row', () => {
		const rows = sourcesFromPublishedLayers([
			fakeLayer('imd-2025', { title: 'IMD 2025 rank' }),
			fakeLayer('imd-2025', { title: 'IMD 2025 decile', id: 'imd-decile' })
		]);
		expect(rows).toHaveLength(1);
		expect(rows[0].layers).toEqual(['IMD 2025 rank', 'IMD 2025 decile']);
		expect(rows[0].usedFor.startsWith('Map layer')).toBe(true);
	});

	it('keeps a published layer with illustrative provenance marked Illustrative', () => {
		const layer = fakeLayer('illustrative');
		layer.provenance = { ...layer.provenance, evidence_type: 'illustrative' };
		expect(sourcesFromPublishedLayers([layer])[0].status).toBe('illustrative');
	});
});

describe('mergeSources', () => {
	it('adds unmatched published sources and orders Live, Illustrative for now, Planned', () => {
		const merged = mergeSources(PLACE_SOURCE_CATALOGUE, sourcesFromPublishedLayers(published));
		const order = merged.map((s) => s.status);
		const rank = { live: 0, illustrative: 1, planned: 2 };
		expect(order).toEqual([...order].sort((a, b) => rank[a] - rank[b]));
		expect(merged.slice(0, 2).map((s) => s.id)).toEqual(['ons-lad-2021-bgc', 'ons-lsoa-2021-from-oa-bgc-v2']);
		expect(merged).toHaveLength(PLACE_SOURCE_CATALOGUE.length + 2);
	});

	it('upgrades a catalogue entry to Live when the pipeline publishes a matching layer', () => {
		const merged = mergeSources(PLACE_SOURCE_CATALOGUE, sourcesFromPublishedLayers([fakeLayer('imd-2025')]));
		const imd = merged.find((s) => s.id === 'imd-2025') as PlaceSource;
		expect(imd.status).toBe('live');
		expect(imd.layers).toEqual(['Layer from imd-2025']);
		expect(imd.provenance).toHaveLength(1);
		expect(imd.name).toBe('English Indices of Deprivation 2025 (IMD)');
		expect(merged.some((s) => s.id === 'imd-2025' && s !== imd)).toBe(false);
	});

	it('does not match on a bare prefix inside another word', () => {
		const merged = mergeSources(PLACE_SOURCE_CATALOGUE, sourcesFromPublishedLayers([fakeLayer('odsal-stadium')]));
		expect(merged.find((s) => s.id === 'nhs-ods')?.status).toBe('illustrative');
		expect(merged.some((s) => s.id === 'odsal-stadium')).toBe(true);
	});

	it('does not mutate the catalogue', () => {
		const before = JSON.stringify(PLACE_SOURCE_CATALOGUE);
		mergeSources(PLACE_SOURCE_CATALOGUE, sourcesFromPublishedLayers([fakeLayer('imd-2025')]));
		expect(JSON.stringify(PLACE_SOURCE_CATALOGUE)).toBe(before);
	});
});

describe('catalogue', () => {
	const byId = Object.fromEntries(PLACE_SOURCE_CATALOGUE.map((s) => [s.id, s]));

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

	it('records the licences the Place plan requires', () => {
		expect(byId['overture-places'].licence.id).toBe('CDLA-Permissive-2.0');
		expect(byId.openstreetmap.licence.id).toBe('ODbL-1.0');
		expect(byId.openstreetmap.licence.terms).toMatch(/share-alike/i);
		expect(byId['sport-england-active-places'].licence.id).toBe('CC-BY-4.0');
		expect(byId['sport-england-active-places'].attribution).toContain('Contains Data © Sport England');
		expect(byId['360giving-grantnav'].licence.id).toBe('CC-BY-SA-4.0');
		expect(byId['360giving-grantnav'].licence.terms).toMatch(/per publisher/i);
		for (const id of ['dfe-gias', 'nhs-ods', 'naptan', 'cqc', 'census-2021-nomis', 'imd-2025', 'desnz-fuel-poverty', 'dwp-cilif', 'mhclg-homelessness', 'charity-commission']) {
			expect(byId[id].licence.id, id).toBe('OGL-UK-3.0');
		}
	});

	it('keeps Connected Kingston and Hounslow Connect as internal analysis only', () => {
		for (const id of ['connected-kingston', 'hounslow-connect']) {
			expect(byId[id].redistributable, id).toBe(false);
			expect(byId[id].licence.id, id).toBe('none');
			expect(byId[id].licence.terms, id).toMatch(/internal analysis only/i);
		}
		expect(PLACE_SOURCE_CATALOGUE.filter((s) => !s.redistributable).map((s) => s.id).sort()).toEqual([
			'connected-kingston',
			'hounslow-connect'
		]);
	});

	it('labels IMD as a composite index and never says "unmet need" or names trustees', () => {
		expect(byId['imd-2025'].evidenceTypes).toEqual(['composite_index']);
		const text = JSON.stringify(PLACE_SOURCE_CATALOGUE).toLowerCase();
		expect(text).not.toContain('unmet need');
		expect(byId['charity-commission'].usedFor).toMatch(/counts only/i);
	});
});

describe('helpers', () => {
	it('labels licences and finds their links', () => {
		expect(licenceLabel('OGL-UK-3.0')).toBe('Open Government Licence v3.0');
		expect(licenceLabel('Something-Else')).toBe('Something-Else');
		expect(licenceUrl({ id: 'CC-BY-4.0' })).toBe('https://creativecommons.org/licenses/by/4.0/');
		expect(licenceUrl({ id: 'ODbL-1.0', url: 'https://www.openstreetmap.org/copyright' })).toBe(
			'https://www.openstreetmap.org/copyright'
		);
		expect(licenceUrl({ id: 'none' })).toBeUndefined();
	});

	it('counts sources by status', async () => {
		const sources = await getPlaceSources(published);
		const counts = countByStatus(sources);
		expect(counts.live + counts.illustrative + counts.planned).toBe(sources.length);
		expect(counts.live).toBeGreaterThanOrEqual(3);
	});

	it('loads published layers from the registry when none are passed', async () => {
		const sources = await getPlaceSources();
		expect(sources.find((s) => s.id === 'ons-lad-2021-bgc')?.status).toBe('live');
	});
});
