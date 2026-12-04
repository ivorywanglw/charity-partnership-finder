import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
	clearServicesCache,
	distanceKm,
	expandTerms,
	getServicesByOrganisation,
	getServicesNear,
	listServices,
	listTaxonomy,
	loadServices,
	normaliseOrganisationName,
	normaliseWebsite,
	provenance,
	SERVICES_DATA_BASE,
	type TaxonomyTerm
} from './services.js';

const ORIGIN = { lat: 51.5, lng: -0.1 };

// Columns deliberately in a different order from the export: the loader must map by header.
const SERVICES_DOC = {
	schema: 'place-services/1',
	retrieved_at: '2026-12-04',
	caveats: ['Open Sessions lists physical activity sessions.'],
	columns: [
		'service_id',
		'lat',
		'lng',
		'name',
		'organisation_name',
		'organisation_website',
		'borough_code',
		'taxonomy_terms',
		'schedule_summary',
		'url'
	],
	rows: [
		// At the origin.
		[
			'svc:a',
			51.5,
			-0.1,
			'Walking Football',
			'The Example Trust Ltd',
			'https://www.example.org/',
			'E09000022',
			['activity:football', 'audience:older-adults'],
			'Weekly, Tue 10:00–11:00',
			'https://opensessions.io/sessions/1'
		],
		// About 1.11 km north, same organisation written differently.
		[
			'svc:b',
			51.51,
			-0.1,
			'Chair Yoga',
			'Example Trust',
			'example.org/about',
			'E09000022',
			['activity:yoga'],
			null,
			'https://opensessions.io/sessions/2'
		],
		// About 5.56 km north.
		[
			'svc:c',
			51.55,
			-0.1,
			'Brockwell parkrun',
			'Brockwell parkrun',
			'https://www.parkrun.org.uk/brockwell/',
			'E09000022',
			['activity:running'],
			'Weekly, Sat 09:00–10:00',
			null
		],
		// No coordinates and a hidden organisation (may be a person's name).
		[
			'svc:d',
			null,
			null,
			'Ballet grade 1',
			null,
			null,
			null,
			['activity:dance'],
			'Weekly, Sat 09:00–09:45',
			null
		],
		// On the Greenwich meridian: lng 0 is a real coordinate, not missing. About 6.93 km east.
		[
			'svc:e',
			51.5,
			0,
			'Hilly Fields parkrun',
			'Hilly Fields parkrun',
			'https://www.parkrun.org.uk/hillyfields/',
			'E09000023',
			['activity:running'],
			'',
			null
		],
		// Row without an id is ignored.
		[null, 51.5, -0.1, 'No id', null, null, null, [], null, null]
	]
};

const TAXONOMY_DOC = {
	schema: 'place-services-taxonomy/1',
	columns: ['id', 'term', 'parent_id', 'vocabulary', 'n_services'],
	rows: [
		['activity:running-walking', 'Running and walking', null, 'activity', 2],
		['activity:running', 'Running (including parkrun)', 'activity:running-walking', 'activity', 2],
		['activity:team-sports', 'Team sports', null, 'activity', 1],
		['activity:football', 'Football', 'activity:team-sports', 'activity', 1],
		['activity:mind-body', 'Yoga, Pilates and mind-body', null, 'activity', 1],
		['activity:yoga', 'Yoga', 'activity:mind-body', 'activity', 1],
		['activity:dance', 'Dance', null, 'activity', 1],
		['activity:swimming', 'Swimming', null, 'activity', 0],
		['audience:older-adults', 'Older adults', null, 'audience', 1]
	]
};

const PROVENANCE_DOC = [
	{
		source_id: 'opensessions-oruk',
		title: 'Open Sessions',
		publisher: 'Open Sessions (opensessions.io)',
		source_url: 'https://opensessions.io/api/rpde/OpenReferralFeed/services',
		licence: 'CC-BY-4.0',
		attribution: 'Contains data from Open Sessions (opensessions.io), licensed under CC BY 4.0',
		retrieved_at: '2026-12-04',
		as_of: '2026-12-04',
		resolution: 'point (session venue)',
		evidence_type: 'directory_listing'
	}
];

function fakeFetch(files: Record<string, unknown>, status: Record<string, number> = {}) {
	const calls: string[] = [];
	const fn = (async (input: RequestInfo | URL) => {
		const url = String(input);
		calls.push(url);
		const name = url.replace(`${SERVICES_DATA_BASE}/`, '');
		const code = status[name] ?? (name in files ? 200 : 404);
		return new Response(code === 200 ? JSON.stringify(files[name]) : 'error', { status: code });
	}) as typeof fetch;
	return { fn, calls };
}

const FILES = {
	'services.json': SERVICES_DOC,
	'taxonomy.json': TAXONOMY_DOC,
	'provenance.json': PROVENANCE_DOC
};

beforeEach(() => clearServicesCache());
afterEach(() => vi.unstubAllGlobals());

describe('import', () => {
	it('does not fetch at import time (safe during SSR)', async () => {
		vi.resetModules();
		const spy = vi.fn();
		vi.stubGlobal('fetch', spy);
		await import('./services.js');
		expect(spy).not.toHaveBeenCalled();
	});
});

describe('listServices', () => {
	it('maps rows by the columns header into typed objects', async () => {
		const { fn, calls } = fakeFetch(FILES);
		const services = await listServices(fn);
		expect(calls).toEqual(['/place/data/services/services.json']);
		expect(services.map((s) => s.service_id)).toEqual([
			'svc:a',
			'svc:b',
			'svc:c',
			'svc:d',
			'svc:e'
		]);
		expect(services[0]).toEqual({
			service_id: 'svc:a',
			name: 'Walking Football',
			organisation_name: 'The Example Trust Ltd',
			organisation_website: 'https://www.example.org/',
			lat: 51.5,
			lng: -0.1,
			borough_code: 'E09000022',
			taxonomy_terms: ['activity:football', 'audience:older-adults'],
			schedule_summary: 'Weekly, Tue 10:00–11:00',
			url: 'https://opensessions.io/sessions/1'
		});
	});

	it('keeps missing values null and real zeros as zero', async () => {
		const { fn } = fakeFetch(FILES);
		const services = await listServices(fn);
		const d = services.find((s) => s.service_id === 'svc:d')!;
		expect(d.lat).toBeNull();
		expect(d.lng).toBeNull();
		expect(d.organisation_name).toBeNull();
		expect(d.borough_code).toBeNull();
		const e = services.find((s) => s.service_id === 'svc:e')!;
		expect(e.lng).toBe(0);
		expect(e.schedule_summary).toBeNull(); // '' becomes null
		const taxonomy = await listTaxonomy(fn);
		expect(taxonomy.find((t) => t.id === 'activity:swimming')!.n_services).toBe(0);
	});

	it('returns caveats with the data', async () => {
		const { fn } = fakeFetch(FILES);
		const data = await loadServices(fn);
		expect(data.retrieved_at).toBe('2026-12-04');
		expect(data.caveats).toHaveLength(1);
	});

	it('fetches each file once and shares the cached promise', async () => {
		const { fn, calls } = fakeFetch(FILES);
		await Promise.all([
			listServices(fn),
			listServices(fn),
			getServicesNear(51.5, -0.1, 1, null, fn)
		]);
		expect(calls.filter((c) => c.endsWith('services.json'))).toHaveLength(1);
	});

	it('does not cache a failed load', async () => {
		const failing = fakeFetch(FILES, { 'services.json': 500 });
		await expect(listServices(failing.fn)).rejects.toThrow(/HTTP 500/);
		const ok = fakeFetch(FILES);
		expect(await listServices(ok.fn)).toHaveLength(5);
	});

	it('rejects a file without the expected columns', async () => {
		const bad = { ...SERVICES_DOC, columns: SERVICES_DOC.columns.filter((c) => c !== 'url') };
		const { fn } = fakeFetch({ ...FILES, 'services.json': bad });
		await expect(listServices(fn)).rejects.toThrow(/missing columns url/);
	});
});

describe('getServicesNear', () => {
	it('filters by radius and sorts nearest first, skipping rows without coordinates', async () => {
		const { fn } = fakeFetch(FILES);
		const near = await getServicesNear(ORIGIN.lat, ORIGIN.lng, 6, undefined, fn);
		expect(near.map((s) => s.service_id)).toEqual(['svc:a', 'svc:b', 'svc:c']);
		expect(near[0].distance_km).toBe(0);
		expect(near[1].distance_km).toBeCloseTo(1.112, 2);
		expect(near[2].distance_km).toBeCloseTo(5.56, 1);
		const wider = await getServicesNear(ORIGIN.lat, ORIGIN.lng, 10, undefined, fn);
		expect(wider.map((s) => s.service_id)).toEqual(['svc:a', 'svc:b', 'svc:c', 'svc:e']);
	});

	it('treats the radius as inclusive and allows zero', async () => {
		const { fn } = fakeFetch(FILES);
		const atPoint = await getServicesNear(ORIGIN.lat, ORIGIN.lng, 0, undefined, fn);
		expect(atPoint.map((s) => s.service_id)).toEqual(['svc:a']);
	});

	it('filters by terms, including children of a parent term', async () => {
		const { fn } = fakeFetch(FILES);
		const team = await getServicesNear(ORIGIN.lat, ORIGIN.lng, 10, ['activity:team-sports'], fn);
		expect(team.map((s) => s.service_id)).toEqual(['svc:a']);
		const leaf = await getServicesNear(ORIGIN.lat, ORIGIN.lng, 10, ['activity:running'], fn);
		expect(leaf.map((s) => s.service_id)).toEqual(['svc:c', 'svc:e']);
		const either = await getServicesNear(
			ORIGIN.lat,
			ORIGIN.lng,
			10,
			['activity:yoga', 'audience:older-adults'],
			fn
		);
		expect(either.map((s) => s.service_id)).toEqual(['svc:a', 'svc:b']);
		expect(await getServicesNear(ORIGIN.lat, ORIGIN.lng, 10, ['activity:unknown'], fn)).toEqual([]);
		// An empty list means no filter.
		expect(await getServicesNear(ORIGIN.lat, ORIGIN.lng, 10, [], fn)).toHaveLength(4);
	});

	it('only loads the taxonomy when filtering by terms', async () => {
		const { fn, calls } = fakeFetch(FILES);
		await getServicesNear(ORIGIN.lat, ORIGIN.lng, 1, undefined, fn);
		expect(calls.some((c) => c.endsWith('taxonomy.json'))).toBe(false);
	});

	it('rejects invalid input', async () => {
		const { fn } = fakeFetch(FILES);
		await expect(getServicesNear(ORIGIN.lat, ORIGIN.lng, -1, undefined, fn)).rejects.toThrow(
			RangeError
		);
		await expect(getServicesNear(Number.NaN, ORIGIN.lng, 1, undefined, fn)).rejects.toThrow(
			RangeError
		);
	});
});

describe('getServicesByOrganisation', () => {
	it('matches a website on its normalised host and groups the organisation', async () => {
		const { fn } = fakeFetch(FILES);
		const matches = await getServicesByOrganisation('http://example.org/contact-us', fn);
		expect(matches).toHaveLength(1);
		expect(matches[0].method).toBe('website');
		expect(matches[0].confidence).toBe(0.95);
		expect(matches[0].services.map((s) => s.service_id)).toEqual(['svc:a', 'svc:b']);
	});

	it('matches a name after normalisation (the, Ltd, punctuation, case)', async () => {
		const { fn } = fakeFetch(FILES);
		const matches = await getServicesByOrganisation('EXAMPLE TRUST LIMITED', fn);
		expect(matches).toHaveLength(1);
		expect(matches[0].method).toBe('name_exact');
		expect(matches[0].services).toHaveLength(2);
	});

	it('keeps parkrun events apart on the shared parkrun host', async () => {
		const { fn } = fakeFetch(FILES);
		const matches = await getServicesByOrganisation(
			'https://www.parkrun.org.uk/hillyfields/course/',
			fn
		);
		expect(matches.map((m) => m.organisation_name)).toEqual(['Hilly Fields parkrun']);
	});

	it('prefers a website match and falls back to the name', async () => {
		const { fn } = fakeFetch(FILES);
		const byBoth = await getServicesByOrganisation(
			{ name: 'Example Trust', website: 'www.example.org' },
			fn
		);
		expect(byBoth[0].method).toBe('website');
		const byName = await getServicesByOrganisation(
			{ name: 'Example Trust', website: 'other.org' },
			fn
		);
		expect(byName[0].method).toBe('name_exact');
	});

	it('ranks weaker name matches lower', async () => {
		const { fn } = fakeFetch(FILES);
		const matches = await getServicesByOrganisation('Brockwell parkrun', fn);
		expect(matches[0]).toMatchObject({
			organisation_name: 'Brockwell parkrun',
			method: 'name_exact',
			confidence: 0.9
		});
		const contains = await getServicesByOrganisation('Hilly Fields parkrun runners group', fn);
		expect(contains[0]).toMatchObject({ method: 'name_contains', confidence: 0.6 });
	});

	it('returns nothing for no match, empty input or hidden organisations', async () => {
		const { fn } = fakeFetch(FILES);
		expect(await getServicesByOrganisation('Unrelated Charity', fn)).toEqual([]);
		expect(await getServicesByOrganisation('   ', fn)).toEqual([]);
		expect(await getServicesByOrganisation({ name: null, website: null }, fn)).toEqual([]);
		const all = await getServicesByOrganisation('Ballet', fn);
		expect(all.flatMap((m) => m.services).some((s) => s.service_id === 'svc:d')).toBe(false);
	});
});

describe('taxonomy and provenance', () => {
	it('lists terms with parents', async () => {
		const { fn } = fakeFetch(FILES);
		const terms = await listTaxonomy(fn);
		expect(terms.find((t) => t.id === 'activity:football')).toEqual({
			id: 'activity:football',
			term: 'Football',
			parent_id: 'activity:team-sports',
			vocabulary: 'activity',
			n_services: 1
		});
	});

	it('expands parent terms to their descendants', () => {
		const terms = TAXONOMY_DOC.rows.map(
			([id, term, parent_id, vocabulary, n]) =>
				({ id, term, parent_id, vocabulary, n_services: n }) as TaxonomyTerm
		);
		expect([...expandTerms(['activity:running-walking'], terms)].sort()).toEqual([
			'activity:running',
			'activity:running-walking'
		]);
		expect([...expandTerms(['nope'], terms)]).toEqual(['nope']);
	});

	it('returns provenance objects', async () => {
		const { fn } = fakeFetch(FILES);
		const p = await provenance(fn);
		expect(p[0].source_id).toBe('opensessions-oruk');
		expect(p[0].evidence_type).toBe('directory_listing');
	});

	it('rejects provenance that is not an array', async () => {
		const { fn } = fakeFetch({ ...FILES, 'provenance.json': { source_id: 'x' } });
		await expect(provenance(fn)).rejects.toThrow(/not an array/);
	});
});

describe('helpers', () => {
	it('normalises organisation names like the staging step', () => {
		expect(normaliseOrganisationName('The Example Trust Ltd')).toBe('example trust');
		expect(normaliseOrganisationName('Honour & Glory Boxing Club')).toBe(
			'honour and glory boxing club'
		);
		expect(normaliseOrganisationName('Café Société CIC')).toBe('cafe societe');
		expect(normaliseOrganisationName(null)).toBe('');
	});

	it('normalises websites to host, keeping the path segment on shared hosts', () => {
		expect(normaliseWebsite('https://www.Example.org/about?x=1')).toBe('example.org');
		expect(normaliseWebsite('example.org')).toBe('example.org');
		expect(normaliseWebsite('https://linktr.ee/ProudSports?utm_source=x')).toBe(
			'linktr.ee/proudsports'
		);
		expect(normaliseWebsite('https://www.parkrun.org.uk/brockwell/')).toBe(
			'parkrun.org.uk/brockwell'
		);
		expect(normaliseWebsite('not a url')).toBe('');
		expect(normaliseWebsite('')).toBe('');
	});

	it('computes great-circle distance', () => {
		expect(distanceKm(51.5, -0.1, 51.5, -0.1)).toBe(0);
		expect(distanceKm(51.5, -0.1, 51.51, -0.1)).toBeCloseTo(1.112, 2);
	});
});
