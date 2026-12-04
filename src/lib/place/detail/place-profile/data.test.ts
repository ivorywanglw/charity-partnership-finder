import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CHARITIES_DATA_BASE, clearCharitiesCache } from '../../real/charities.js';
import {
	SERVICES_DATA_BASE,
	clearServicesCache,
	type OrganisationMatch
} from '../../real/services.js';
import type { CharityRef, Provenance } from '../../types.js';
import {
	charityNumber,
	getActivityTags,
	getAreasOfOperation,
	getPlaceProfile,
	getServices,
	mergeMatches,
	pickProvenance
} from './data.js';

const prov = (source_id: string, evidence_type: Provenance['evidence_type']): Provenance => ({
	source_id,
	title: source_id,
	publisher: 'Publisher',
	source_url: '',
	licence: 'OGL-UK-3.0',
	attribution: '',
	retrieved_at: '2026-12-04',
	as_of: '2026-12-04',
	resolution: 'charity',
	evidence_type
});

const CHARITIES_PROVENANCE = [
	prov('ccew-register-2026-12-04', 'directory_listing'),
	prov('ccew-registered-address-postcodes-io-2026-12-04', 'registered_address'),
	prov('ukcat-ab48ff3a', 'modelled_estimate'),
	prov('ccew-shared-trustees-by-id-2026-12-04', 'administrative_count')
];
const SERVICES_PROVENANCE = [
	prov('opensessions-oruk', 'directory_listing'),
	prov('ons-lad-2021-bgc', 'reference_geography')
];

// Shard 12 holds every charity number ending in 12.
const PROFILES_12 = {
	'1000012': {
		name: 'HACKNEY YOUTH TRUST',
		income: 120000,
		registered_borough: 'E09000012',
		lat: 51.55,
		lng: -0.06,
		areas: ['E09000012', 'E09000007', 'W06000015'],
		throughout_london: false,
		national: false,
		// LE106 arrives without its top-level tag, as some real profiles do.
		ukcat: [
			['ED', 'Education'],
			['ED102', 'Further education'],
			['LE106', 'Sports']
		],
		shared_trustees: [[1000999, 2, 'trustee_id']]
	},
	'1000112': {
		name: 'No Area Listed',
		income: null,
		registered_borough: 'E09000001',
		lat: null,
		lng: null,
		areas: [],
		throughout_london: null,
		national: null,
		ukcat: [],
		shared_trustees: []
	},
	'1000212': {
		name: 'National Trust For Things',
		income: 0,
		registered_borough: null,
		lat: null,
		lng: null,
		areas: [],
		throughout_london: false,
		national: true,
		ukcat: [['HE', 'Health']],
		shared_trustees: []
	}
};

const svc = (
	id: string,
	name: string | null,
	org: string,
	website: string | null,
	borough: string | null,
	schedule: string | null,
	url: string
) => [id, name, org, website, 51.5, -0.1, borough, ['activity:football'], schedule, url];

const SERVICES = {
	retrieved_at: '2026-12-04',
	caveats: [],
	columns: [
		'service_id',
		'name',
		'organisation_name',
		'organisation_website',
		'lat',
		'lng',
		'borough_code',
		'taxonomy_terms',
		'schedule_summary',
		'url'
	],
	rows: [
		svc(
			'svc:1',
			'Youth Football',
			'Hackney Youth Trust',
			'https://hackneyyouth.org/',
			'E09000012',
			'Weekly, Sat 10:00–11:00',
			'https://opensessions.io/sessions/1'
		),
		svc(
			'svc:2',
			'Netball',
			'Hackney Youth Trust Ltd',
			'hackneyyouth.org',
			null,
			null,
			'https://opensessions.io/sessions/2'
		),
		svc(
			'svc:3',
			'Guarded',
			'Hackney Youth Trust',
			'https://hackneyyouth.org/',
			'E09000012',
			null,
			'https://www.connectedkingston.uk/services/3'
		),
		svc(
			'svc:4',
			'Walking',
			'Other Org',
			'https://other.org/',
			'E09000007',
			null,
			'https://opensessions.io/sessions/4'
		)
	]
};

// Only the categories table is read for tag labels.
const PROVISION = {
	as_of: '2026-12-04',
	columns: ['borough', 'category', 'local', 'all'],
	rows: [],
	totals: { columns: ['borough', 'local_total', 'all_total', 'x', 'y'], rows: [] },
	categories: {
		columns: ['code', 'name', 'charities'],
		rows: [
			['ED', 'Education', 10],
			['LE', 'Leisure', 5]
		]
	}
};

const FILES: Record<string, unknown> = {
	[`${CHARITIES_DATA_BASE}/provenance.json`]: CHARITIES_PROVENANCE,
	[`${CHARITIES_DATA_BASE}/profiles/12.json`]: PROFILES_12,
	[`${CHARITIES_DATA_BASE}/provision.json`]: PROVISION,
	[`${SERVICES_DATA_BASE}/provenance.json`]: SERVICES_PROVENANCE,
	[`${SERVICES_DATA_BASE}/services.json`]: SERVICES
};

function fakeFetch(files: Record<string, unknown> = FILES) {
	return vi.fn(async (input: RequestInfo | URL) => {
		const url = String(input);
		return url in files
			? new Response(JSON.stringify(files[url]), { status: 200 })
			: new Response('not found', { status: 404 });
	}) as unknown as typeof fetch & ReturnType<typeof vi.fn>;
}

const charity = (number: string, name: string, extra: Partial<CharityRef> = {}): CharityRef => ({
	id: `GB-CHC-${number}`,
	name,
	number,
	...extra
});

const ids = (p: Provenance | Provenance[]) => (Array.isArray(p) ? p : [p]).map((x) => x.source_id);

beforeEach(() => {
	clearCharitiesCache();
	clearServicesCache();
});

describe('charityNumber', () => {
	it('reads the number, or the GB-CHC id when the number is missing', () => {
		expect(charityNumber({ id: 'x', number: '1000012' })).toBe('1000012');
		expect(charityNumber({ id: 'GB-CHC-1000212', number: '' })).toBe('1000212');
		expect(charityNumber({ id: 'GB-COH-123', number: '' })).toBeNull();
	});
});

describe('pickProvenance', () => {
	it('picks by source_id prefix and never returns an empty list', () => {
		expect(ids(pickProvenance(CHARITIES_PROVENANCE, 'ukcat-'))).toEqual(['ukcat-ab48ff3a']);
		expect(pickProvenance(CHARITIES_PROVENANCE, 'nope-')).toHaveLength(4);
	});
});

describe('getPlaceProfile (real loaders, fake fetch)', () => {
	it('returns UK-CAT tags, declared areas, registered borough and inferred services', async () => {
		const fetchFn = fakeFetch();
		const p = await getPlaceProfile(charity('1000012', 'Hackney Youth Trust'), fetchFn);

		expect(p.tags.value).toEqual([
			{ code: 'ED', label: 'Education', tags: [{ code: 'ED102', label: 'Further education' }] },
			{ code: 'LE', label: 'Leisure', tags: [{ code: 'LE106', label: 'Sports' }] }
		]);
		expect(ids(p.tags.provenance)).toEqual(['ukcat-ab48ff3a']);

		// London boroughs only, in borough code order; the Welsh code is dropped.
		expect(p.areas.value).toEqual({
			throughoutLondon: false,
			national: false,
			boroughs: [
				{ code: 'E09000007', name: 'Camden' },
				{ code: 'E09000012', name: 'Hackney' }
			]
		});
		expect(ids(p.areas.provenance)).toEqual(['ccew-register-2026-12-04']);

		expect(p.registered.value).toEqual({
			kind: 'registered_address',
			borough: { code: 'E09000012', name: 'Hackney' }
		});
		expect(ids(p.registered.provenance)).toEqual([
			'ccew-registered-address-postcodes-io-2026-12-04'
		]);

		const matches = p.services.value ?? [];
		expect(matches).toHaveLength(1);
		const [m] = matches;
		expect(m).toMatchObject({
			organisationName: 'Hackney Youth Trust',
			method: 'name_exact',
			confidence: 0.9,
			inferred: true
		});
		// Sorted by name; the session from an excluded directory is dropped.
		expect(m.services.map((s) => s.id)).toEqual(['svc:2', 'svc:1']);
		expect(m.services[1]).toEqual({
			id: 'svc:1',
			name: 'Youth Football',
			venue: {
				kind: 'service_location',
				borough: { code: 'E09000012', name: 'Hackney' },
				lat: 51.5,
				lng: -0.1
			},
			schedule: 'Weekly, Sat 10:00–11:00',
			source: 'Open Sessions',
			url: 'https://opensessions.io/sessions/1'
		});
		// Missing values stay null.
		expect(m.services[0].venue.borough).toBeNull();
		expect(m.services[0].schedule).toBeNull();
		expect(ids(p.services.provenance)).toEqual(['opensessions-oruk', 'ons-lad-2021-bgc']);

		for (const part of [p.tags, p.areas, p.registered, p.services]) {
			expect('illustrative' in part).toBe(false);
			for (const x of Array.isArray(part.provenance) ? part.provenance : [part.provenance]) {
				expect(x.evidence_type).not.toBe('illustrative');
			}
		}

		// Only the small files: one profile shard, provenance and services.
		const urls = new Set(fetchFn.mock.calls.map((call: unknown[]) => String(call[0])));
		expect([...urls].sort()).toEqual(Object.keys(FILES).sort());
	});

	it('prefers a website match over a name match', async () => {
		const { value } = await getServices(
			{ ...charity('1000012', 'HYT'), website: 'www.hackneyyouth.org' },
			fakeFetch()
		);
		expect(value?.map((m) => [m.method, m.confidence])).toEqual([['website', 0.95]]);
	});

	it('keeps an empty tag list apart from no data, and no listed area as No data', async () => {
		const p = await getPlaceProfile(charity('1000112', 'No Area Listed'), fakeFetch());
		expect(p.tags.value).toEqual([]);
		expect(p.areas.value).toBeNull();
		expect(p.registered.value?.borough).toEqual({ code: 'E09000001', name: 'City of London' });
		expect(p.services.value).toEqual([]);
	});

	it('flags national declarations and an unresolved registered borough', async () => {
		const p = await getPlaceProfile(charity('1000212', 'National Trust For Things'), fakeFetch());
		expect(p.areas.value).toEqual({ throughoutLondon: false, national: true, boroughs: [] });
		expect(p.registered.value).toEqual({ kind: 'registered_address', borough: null });
	});

	it('returns No data for a charity that is not in the London export', async () => {
		const p = await getPlaceProfile(charity('1000312', 'Other Org'), fakeFetch());
		expect(p.tags.value).toBeNull();
		expect(p.areas.value).toBeNull();
		expect(p.registered.value).toBeNull();
		// Services are matched by name even without a register profile.
		expect(p.services.value?.map((m) => m.organisationName)).toEqual(['Other Org']);
	});

	it('uses the GB-CHC id when the number is missing', async () => {
		const { value } = await getAreasOfOperation(
			{ id: 'GB-CHC-1000212', name: 'X', number: '' },
			fakeFetch()
		);
		expect(value?.national).toBe(true);
	});

	it('labels a group by its code when category names cannot be loaded', async () => {
		const files = { ...FILES };
		delete files[`${CHARITIES_DATA_BASE}/provision.json`];
		const { value } = await getActivityTags(
			charity('1000012', 'Hackney Youth Trust'),
			fakeFetch(files)
		);
		expect(value?.map((g) => g.label)).toEqual(['Education', 'LE']);
	});

	it('rejects when a file cannot be loaded', async () => {
		const files = { ...FILES };
		delete files[`${SERVICES_DATA_BASE}/services.json`];
		await expect(
			getPlaceProfile(charity('1000012', 'Hackney Youth Trust'), fakeFetch(files))
		).rejects.toThrow(/HTTP 404/);
	});
});

describe('mergeMatches', () => {
	const service = (id: string) => ({
		service_id: id,
		name: id,
		organisation_name: 'Org',
		organisation_website: null,
		lat: null,
		lng: null,
		borough_code: null,
		taxonomy_terms: [],
		schedule_summary: null,
		url: null
	});
	const match = (method: OrganisationMatch['method'], confidence: number): OrganisationMatch => ({
		organisation_name: 'Org',
		organisation_website: null,
		method,
		confidence,
		services: [service('s1')]
	});

	it('keeps the best match per organisation across queries', () => {
		const out = mergeMatches([[match('name_tokens', 0.4)], [match('name_exact', 0.9)]]);
		expect(out.map((m) => [m.method, m.confidence])).toEqual([['name_exact', 0.9]]);
	});

	it('drops an organisation whose only sessions come from an excluded directory', () => {
		const m = {
			...match('website', 0.95),
			services: [{ ...service('s1'), url: 'https://hounslowconnect.com/s/1' }]
		};
		expect(mergeMatches([[m]])).toEqual([]);
	});
});
