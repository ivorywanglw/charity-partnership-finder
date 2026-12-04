/**
 * Place profile data. ILLUSTRATIVE: every function returns fake values, stable per charity,
 * marked `illustrative: true` with illustrative provenance. The signatures are the ones the
 * real API should keep (UK-CAT tags, register areas of operation, Open Referral UK services
 * from Open Sessions), so real data can replace the bodies without touching components.
 */
import { ILLUSTRATIVE, LONDON_BOROUGHS, fakePointsNear, seeded } from '../../fake.js';
import type { Borough } from '../../boroughs.js';
import type { CharityRef, Provenance } from '../../types.js';
import type {
	ActivityTag,
	DeclaredAreas,
	PlaceProfile,
	ScheduleRule,
	Service,
	ServiceLocation,
	Sourced,
	Weekday
} from './profile.js';

export type { PlaceProfile } from './profile.js';

export const TAGS_PROVENANCE: Provenance = {
	...ILLUSTRATIVE,
	source_id: 'illustrative-uk-cat',
	title: 'Illustrative activity tags in the shape of UK-CAT (UK Charity Activity Tags)',
	resolution: 'charity'
};

export const AREAS_PROVENANCE: Provenance = {
	...ILLUSTRATIVE,
	source_id: 'illustrative-areas-of-operation',
	title: 'Illustrative areas of operation in the shape of the charity register declaration',
	resolution: 'borough'
};

export const SERVICES_PROVENANCE: Provenance = {
	...ILLUSTRATIVE,
	source_id: 'illustrative-open-sessions',
	title: 'Illustrative services in the shape of Open Referral UK listings (Open Sessions)',
	resolution: 'service'
};

export const SERVICES_SOURCE = 'Open Sessions';

const keyOf = (charity: CharityRef) => charity.number || charity.id;

const TAGS: (ActivityTag & { words: string[] })[] = [
	{ code: 'CYP', label: 'Children and young people', words: ['child', 'young', 'youth', 'school'] },
	{ code: 'OLD', label: 'Older people', words: ['older', 'elderly', 'age', 'retire'] },
	{ code: 'EDU', label: 'Education and training', words: ['educat', 'learn', 'train', 'skill'] },
	{ code: 'HEA', label: 'Health and wellbeing', words: ['health', 'wellbeing', 'disab', 'care'] },
	{ code: 'MEN', label: 'Mental health', words: ['mental', 'loneli', 'isolat'] },
	{ code: 'FOO', label: 'Food and nutrition', words: ['food', 'meal', 'hunger', 'nutrition'] },
	{ code: 'HOU', label: 'Housing and homelessness', words: ['housing', 'homeless', 'shelter'] },
	{ code: 'ART', label: 'Arts and culture', words: ['art', 'music', 'theatre', 'culture'] },
	{ code: 'SPO', label: 'Sport and recreation', words: ['sport', 'football', 'exercise', 'recreation'] },
	{ code: 'ADV', label: 'Advice and advocacy', words: ['advice', 'advocacy', 'rights', 'legal'] },
	{ code: 'ENV', label: 'Environment', words: ['environment', 'green', 'climate', 'garden'] },
	{ code: 'COM', label: 'Community development', words: ['community', 'neighbour', 'local'] }
];

const SERVICE_NAMES = [
	{ name: 'Homework club', description: 'After-school study support.' },
	{ name: 'Coffee morning', description: 'Informal drop-in to meet others.' },
	{ name: 'Advice drop-in', description: 'Help with benefits, housing and debt.' },
	{ name: 'Walking group', description: 'Gentle group walks, all abilities.' },
	{ name: 'Food pantry', description: 'Low-cost groceries for members.' },
	{ name: 'Youth football', description: 'Coached sessions for ages 8 to 16.' },
	{ name: 'Carers support group', description: 'Peer support for unpaid carers.' },
	{ name: 'Digital skills session', description: null }
];

const VENUES = ['Community hall', 'Library meeting room', 'Youth centre', 'Church hall', 'Sports centre'];
const SLOTS: [string, string][] = [
	['09:30', '11:30'],
	['10:00', '12:00'],
	['13:00', '15:00'],
	['16:00', '18:00'],
	['18:30', '20:30']
];
const WEEKDAYS: Weekday[] = ['MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'];

const pick = <T>(items: T[], key: string): T => items[Math.floor(seeded(key) * items.length)];

/** London boroughs nearest the charity's location, or a stable pseudo-random order without one. */
function boroughsByProximity(charity: CharityRef): Borough[] {
	const { lat, lng } = charity;
	const k = keyOf(charity);
	if (lat == null || lng == null) {
		return [...LONDON_BOROUGHS].sort((a, b) => seeded(k + a.code) - seeded(k + b.code));
	}
	const cos = Math.cos((lat * Math.PI) / 180);
	const d = (b: Borough) => (b.lat - lat) ** 2 + ((b.lng - lng) * cos) ** 2;
	return [...LONDON_BOROUGHS].sort((a, b) => d(a) - d(b));
}

/** UK-CAT activity tags for a charity. */
export async function getActivityTags(charity: CharityRef): Promise<Sourced<ActivityTag[]>> {
	const k = keyOf(charity);
	const base = { provenance: TAGS_PROVENANCE, illustrative: true };
	if (seeded(`tags:${k}`) < 0.06) return { ...base, value: null };
	const purpose = (charity.purpose ?? '').toLowerCase();
	const picks = TAGS.filter((t) => t.words.some((w) => purpose.includes(w))).slice(0, 4);
	const want = 2 + Math.floor(seeded(`tags-n:${k}`) * 3);
	for (let i = 0; picks.length < want && i < 40; i++) {
		const t = pick(TAGS, `tag:${k}:${i}`);
		if (!picks.includes(t)) picks.push(t);
	}
	return { ...base, value: picks.map(({ code, label }) => ({ code, label })) };
}

/** Areas of operation the charity declares (named boroughs, throughout London, or national). */
export async function getAreasOfOperation(charity: CharityRef): Promise<Sourced<DeclaredAreas>> {
	const k = keyOf(charity);
	const base = { provenance: AREAS_PROVENANCE, illustrative: true };
	const r = seeded(`areas:${k}`);
	if (r < 0.05) return { ...base, value: null };
	if (r < 0.17) return { ...base, value: { throughoutLondon: false, national: true, boroughs: [] } };
	if (r < 0.35) return { ...base, value: { throughoutLondon: true, national: false, boroughs: [] } };
	const n = 1 + Math.floor(seeded(`areas-n:${k}`) * 4);
	const boroughs = boroughsByProximity(charity)
		.slice(0, n)
		.map(({ code, name }) => ({ code, name }));
	return { ...base, value: { throughoutLondon: false, national: false, boroughs } };
}

function fakeSchedule(salt: string): ScheduleRule[] | null {
	if (seeded(`${salt}:none`) < 0.12) return null;
	const rules: ScheduleRule[] = [];
	const count = seeded(`${salt}:count`) < 0.75 ? 1 : 2;
	for (let i = 0; i < count; i++) {
		const first = pick(WEEKDAYS, `${salt}:day${i}`);
		const second = pick(WEEKDAYS, `${salt}:day2${i}`);
		const byday = seeded(`${salt}:two${i}`) < 0.3 && second !== first ? [first, second] : [first];
		const [opens_at, closes_at] = pick(SLOTS, `${salt}:slot${i}`);
		const interval = seeded(`${salt}:interval${i}`) < 0.15 ? 2 : 1;
		rules.push({ byday, opens_at, closes_at, interval });
	}
	return rules;
}

function fakeLocation(charity: CharityRef, home: Borough, salt: string): ServiceLocation | null {
	const r = seeded(`${salt}:loc`);
	if (r < 0.1) return null;
	if (r < 0.45) return { kind: 'registered_address', address: null, postcode: charity.postcode ?? null };
	const [point] = fakePointsNear(home.lat, home.lng, 1, ['venue'], salt, 1.5);
	return {
		kind: 'service_location',
		name: pick(VENUES, `${salt}:venue`),
		address: home.name,
		postcode: null,
		lat: point.lat,
		lng: point.lng
	};
}

/** Services the charity lists (Open Referral UK shape, published by Open Sessions). */
export async function getServices(charity: CharityRef): Promise<Sourced<Service[]>> {
	const k = keyOf(charity);
	const base = { provenance: SERVICES_PROVENANCE, illustrative: true };
	if (seeded(`services:${k}`) < 0.06) return { ...base, value: null };
	const count = Math.floor(seeded(`services-n:${k}`) * 4);
	const home = boroughsByProximity(charity)[0];
	const services: Service[] = [];
	const used = new Set<string>();
	for (let i = 0; services.length < count && i < 20; i++) {
		const template = pick(SERVICE_NAMES, `svc:${k}:${i}`);
		if (used.has(template.name)) continue;
		used.add(template.name);
		const salt = `svc:${k}:${i}`;
		services.push({
			id: `${k}-svc-${i}`,
			name: template.name,
			description: template.description,
			location: fakeLocation(charity, home, salt),
			schedule: fakeSchedule(salt),
			source: SERVICES_SOURCE,
			url: null
		});
	}
	return { ...base, value: services };
}

/** Everything the "Where they work" section shows, loaded together. */
export async function getPlaceProfile(charity: CharityRef): Promise<PlaceProfile> {
	const [tags, areas, services] = await Promise.all([
		getActivityTags(charity),
		getAreasOfOperation(charity),
		getServices(charity)
	]);
	return { tags, areas, services };
}
