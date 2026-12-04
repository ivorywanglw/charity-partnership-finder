import { describe, expect, it } from 'vitest';
import boroughBoundary from '../../published/layers/london-boroughs-2021.json';
import { LONDON_BOROUGHS } from '../../boroughs.js';
import type { LayerManifestEntry } from '../../manifest.js';
import type { Provenance } from '../../types.js';
import {
	AREAS_LAYER_ID,
	DECLARED_COLOR,
	NO_DATA,
	NOT_DECLARED_COLOR,
	OWNER,
	WIDE_COLOR,
	areaBasis,
	areaRows,
	buildAreasLayer,
	confidenceLabel,
	coverage,
	declaredBoroughCodes,
	groupActivityTags,
	matchKey,
	matchMethodLabel,
	namedBoroughCodes,
	scheduleText,
	type DeclaredAreas
} from './profile.js';

const boundary = boroughBoundary as LayerManifestEntry;
const hackney = { code: 'E09000012', name: 'Hackney' };
const camden = { code: 'E09000007', name: 'Camden' };
const named: DeclaredAreas = {
	throughoutLondon: false,
	national: false,
	boroughs: [hackney, camden]
};
const register: Provenance = {
	source_id: 'ccew-register-2026-12-04',
	title: 'Register of charities',
	publisher: 'Charity Commission for England and Wales',
	source_url: 'https://register-of-charities.charitycommission.gov.uk/',
	licence: 'OGL-UK-3.0',
	attribution: 'Contains public sector information',
	retrieved_at: '2026-12-04',
	as_of: '2026-12-04',
	resolution: 'charity',
	evidence_type: 'directory_listing'
};

describe('activity tags', () => {
	it('groups tags under their two-letter UK-CAT category in code order', () => {
		expect(
			groupActivityTags([
				{ code: 'RL106', label: 'Judaism' },
				{ code: 'ED102', label: 'Further education' },
				{ code: 'ED', label: 'Education' },
				{ code: 'RL', label: 'Religion' }
			])
		).toEqual([
			{ code: 'ED', label: 'Education', tags: [{ code: 'ED102', label: 'Further education' }] },
			{ code: 'RL', label: 'Religion', tags: [{ code: 'RL106', label: 'Judaism' }] }
		]);
	});

	it('names a group without its top-level tag from the category list, else by code', () => {
		const tags = [{ code: 'HE101', label: 'Hospitals' }];
		expect(groupActivityTags(tags, { HE: 'Health' })).toEqual([
			{ code: 'HE', label: 'Health', tags: [{ code: 'HE101', label: 'Hospitals' }] }
		]);
		expect(groupActivityTags(tags)).toEqual([
			{ code: 'HE', label: 'HE', tags: [{ code: 'HE101', label: 'Hospitals' }] }
		]);
		expect(groupActivityTags([])).toEqual([]);
	});
});

describe('declared areas', () => {
	it('covers the named boroughs only, ignoring unknown codes', () => {
		const areas = { ...named, boroughs: [...named.boroughs, { code: 'X', name: 'X' }] };
		expect([...declaredBoroughCodes(areas)].sort()).toEqual([camden.code, hackney.code]);
		expect([...namedBoroughCodes(areas)].sort()).toEqual([camden.code, hackney.code]);
	});

	it('covers every London borough when throughout London or national', () => {
		const london = { throughoutLondon: true, national: false, boroughs: [] };
		const national = { throughoutLondon: false, national: true, boroughs: [] };
		expect(declaredBoroughCodes(london).size).toBe(33);
		expect(declaredBoroughCodes(national).size).toBe(33);
		expect(namedBoroughCodes(national).size).toBe(0);
	});

	it('says why each borough is covered, named first', () => {
		const areas = { throughoutLondon: true, national: true, boroughs: [hackney] };
		expect(areaBasis(areas, hackney.code)).toBe('named');
		expect(areaBasis(areas, camden.code)).toBe('throughout_london');
		expect(areaBasis({ ...areas, throughoutLondon: false }, camden.code)).toBe('national');
		expect(areaBasis(named, 'E09000001')).toBeNull();
		expect(areaBasis(areas, 'X')).toBeNull();
	});

	it('gives numerator and denominator and one table row per borough', () => {
		expect(coverage(named)).toEqual({ declared: 2, named: 2, total: 33 });
		expect(coverage({ ...named, throughoutLondon: true })).toEqual({
			declared: 33,
			named: 2,
			total: 33
		});
		expect(coverage({ throughoutLondon: false, national: false, boroughs: [] })).toEqual({
			declared: 0,
			named: 0,
			total: 33
		});
		const rows = areaRows(named);
		expect(rows).toHaveLength(LONDON_BOROUGHS.length);
		expect(
			rows
				.filter((r) => r.declared)
				.map((r) => [r.name, r.basis])
				.sort()
		).toEqual([
			['Camden', 'named'],
			['Hackney', 'named']
		]);
		expect(rows.find((r) => r.code === 'E09000001')).toMatchObject({
			declared: false,
			basis: null
		});
	});
});

describe('buildAreasLayer', () => {
	const layer = buildAreasLayer(named, boundary, { provenance: register });

	it('reuses the borough boundary geometry with an owner-prefixed id', () => {
		expect(layer.kind).toBe('polygon');
		expect(layer.id).toBe(AREAS_LAYER_ID);
		expect(layer.id.startsWith(`${OWNER}:`)).toBe(true);
		expect(layer.url).toBe(boundary.url);
		expect(layer.featureIdProperty).toBe('code');
		expect(layer.level).toBe('borough');
	});

	it('fills only the named boroughs and labels every borough', () => {
		expect(layer.fillByCode).toEqual({
			[hackney.code]: DECLARED_COLOR,
			[camden.code]: DECLARED_COLOR
		});
		expect(Object.keys(layer.tooltipByCode ?? {})).toHaveLength(33);
		expect(layer.tooltipByCode?.[hackney.code]).toBe('Named in the declared area of operation');
		expect(layer.tooltipByCode?.['E09000001']).toBe('Not declared');
		expect(layer.legend?.map((l) => l.color)).toEqual([DECLARED_COLOR, NOT_DECLARED_COLOR]);
	});

	it('fills boroughs covered by a wider declaration in a lighter colour', () => {
		const wide = buildAreasLayer({ ...named, throughoutLondon: true }, boundary, {
			provenance: [register]
		});
		expect(wide.fillByCode?.[hackney.code]).toBe(DECLARED_COLOR);
		expect(wide.fillByCode?.['E09000001']).toBe(WIDE_COLOR);
		expect(Object.keys(wide.fillByCode ?? {})).toHaveLength(33);
		expect(wide.tooltipByCode?.['E09000001']).toBe('Covered by a Throughout London declaration');
		expect(wide.legend?.map((l) => l.label)).toContain('Covered by Throughout London declaration');
	});

	it('is real data and cites the register and the boundaries', () => {
		expect(layer.illustrative).toBeFalsy();
		const sources = (Array.isArray(layer.provenance) ? layer.provenance : [layer.provenance]).map(
			(p) => p.evidence_type
		);
		expect(sources).toEqual(['directory_listing', 'reference_geography']);
	});
});

describe('services helpers', () => {
	it('labels match method and confidence in plain words', () => {
		expect(matchMethodLabel('website')).toBe('same website');
		expect(matchMethodLabel('name_tokens')).toBe('shared words in the name');
		expect(confidenceLabel(0.95)).toBe('High');
		expect(confidenceLabel(0.6)).toBe('Medium');
		expect(confidenceLabel(0.35)).toBe('Low');
	});

	it('shows No data for a missing schedule', () => {
		expect(scheduleText(null)).toBe(NO_DATA);
		expect(scheduleText('  ')).toBe(NO_DATA);
		expect(scheduleText('Weekly, Sat 09:00–10:00')).toBe('Weekly, Sat 09:00–10:00');
	});

	it('keys organisations by name and website', () => {
		expect(matchKey({ organisationName: 'A', organisationWebsite: null })).toBe('A|');
	});
});
