/**
 * Collaborate data access, shaped like the future API (the pipeline's collaboration
 * suggestions view, a versioned `place_*` table in D1 keyed by focus charity, borough and reason).
 *
 * EVERY VALUE HERE IS ILLUSTRATIVE: generated deterministically with seeded() so the
 * interface can be built before real data lands. Replace the function bodies with real
 * calls later and keep the types.
 *
 * Rules kept even for fake data:
 * - Locations are service locations inside declared operating boroughs. Registered
 *   addresses are never used as where a charity works.
 * - Board links are a count only. No trustee names or IDs are generated or returned.
 * - The referral group uses Open Sessions and CQC style listings only. Kingston and
 *   Hounslow council service data are never used.
 * - No score: each reason carries its own raw value.
 */
import { ILLUSTRATIVE, LONDON_BOROUGHS, fakePointsNear, seeded } from '#lib/place/fake.js';
import type { Borough } from '#lib/place/boroughs.js';
import {
	ACTIVITY_LABELS,
	ACTIVITY_TAGS,
	COMPLEMENTARY_ACTIVITIES,
	complementaryPair,
	type ActivityTag,
	type ComplementaryPair
} from './complementary.js';
import {
	REASON_META,
	buildGroups,
	type CollaborationQuery,
	type CollaborationResult,
	type MapAnchor,
	type Reason,
	type SuggestedCharity,
	type Suggestion,
	type WarmRoute
} from './logic.js';

export type {
	CollaborationQuery,
	CollaborationResult,
	Reason,
	ReasonGroup,
	ReasonKind,
	SuggestedCharity,
	Suggestion,
	WarmRoute
} from './logic.js';

export const CURRENT_YEAR = 2026;
export const PERIOD_OPTIONS = [1, 3, 5, 10] as const;
export const DEFAULT_PERIOD_YEARS = 5;

const POOL_SIZE = 20;

const SOURCES = {
	complementary: { label: 'Complementary activities table (owner TBC)', url: '#collaborate-complementary' },
	provision: { label: 'Place need × provision (tertiles across London)', url: 'https://data.london.gov.uk/' },
	openSessions: { label: 'Open Sessions listing', url: 'https://opensessions.io/' },
	cqc: { label: 'CQC register', url: 'https://www.cqc.org.uk/' },
	grants: { label: '360Giving grant records', url: 'https://www.threesixtygiving.org/' },
	register: { label: 'Charity Commission register (count only)', url: 'https://register-of-charities.charitycommission.gov.uk/' },
	navca: { label: 'NAVCA members', url: 'https://navca.org.uk/' },
	ukcf: { label: 'UK Community Foundations', url: 'https://www.ukcommunityfoundations.org/' }
} as const;

const PREFIXES = [
	'Northbank',
	'Riverside',
	'Eastgate',
	'Hillcrest',
	'Meadowside',
	'Lantern',
	'Harbour',
	'Oakfield',
	'Bridgeway',
	'Willowbrook',
	'Southfield',
	'Ashgrove',
	'Beacon',
	'Fernhill',
	'Elmstead',
	'Larkspur'
];

const NOUNS: Record<ActivityTag, string> = {
	food_poverty: 'Food Hub',
	debt_advice: 'Money Advice',
	homelessness: 'Housing Project',
	mental_health: 'Wellbeing Network',
	older_people: 'Later Life Club',
	transport: 'Community Transport',
	children_youth: 'Youth Project',
	family_support: 'Family Centre',
	employment: 'Jobs Club',
	skills: 'Learning Centre',
	refugees: 'Refugee Welcome',
	legal_advice: 'Legal Advice Clinic',
	energy_advice: 'Warm Homes Advice'
};

const FUNDERS = [
	'Riverside Community Fund',
	'Thamesbank Trust',
	'Northgate Foundation',
	'Lantern Charitable Trust',
	'Harbourline Fund',
	'Oakfield Giving',
	'Meridian Neighbourhood Trust',
	'Wren Foundation'
];

/** Need ↔ activity mapping used for "Fills a gap where you work" (illustrative subset). */
const NEED_ACTIVITY: { need: string; activity: ActivityTag }[] = [
	{ need: 'Fuel poverty', activity: 'energy_advice' },
	{ need: 'Problem debt', activity: 'debt_advice' },
	{ need: 'Food insecurity', activity: 'food_poverty' },
	{ need: 'Loneliness in later life', activity: 'older_people' },
	{ need: 'Youth unemployment', activity: 'employment' },
	{ need: 'Rough sleeping', activity: 'homelessness' }
];

const AGE_GROUPS = ['adults 18+', 'people aged 60+', 'young people 11–19', 'families with children under 5', 'all ages'];

const pick = <T>(list: readonly T[], key: string): T => list[Math.floor(seeded(key) * list.length)];

function boroughByCode(code: string): Borough | undefined {
	return LONDON_BOROUGHS.find((b) => b.code === code);
}

function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
	const rad = Math.PI / 180;
	const dLat = (b.lat - a.lat) * rad;
	const dLng = (b.lng - a.lng) * rad;
	const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
	return 2 * 6371 * Math.asin(Math.sqrt(h));
}

const yearsSince = (periodYears: number) => CURRENT_YEAR - periodYears + 1;

type FocusProfile = {
	activities: ActivityTag[];
	boroughs: Borough[];
	grants: { funder: string; year: number }[];
};

function focusProfile(focusId: string): FocusProfile {
	const a1 = pick(ACTIVITY_TAGS, `focus|${focusId}|act1`);
	const a2 = pick(ACTIVITY_TAGS, `focus|${focusId}|act2`);
	const count = 1 + Math.floor(seeded(`focus|${focusId}|nb`) * 3);
	const start = Math.floor(seeded(`focus|${focusId}|b0`) * LONDON_BOROUGHS.length);
	const step = 1 + Math.floor(seeded(`focus|${focusId}|bs`) * 5);
	const boroughs = Array.from({ length: count }, (_, i) => LONDON_BOROUGHS[(start + i * step) % LONDON_BOROUGHS.length]);
	const grants = FUNDERS.filter((f) => seeded(`focus|${focusId}|g|${f}`) < 0.45).map((funder) => ({
		funder,
		year: 2017 + Math.floor(seeded(`focus|${focusId}|gy|${funder}`) * 10)
	}));
	return { activities: a1 === a2 ? [a1] : [a1, a2], boroughs: [...new Set(boroughs)], grants };
}

function boroughGap(b: Borough) {
	if (seeded(`gap|${b.code}`) < 0.15) return null;
	return pick(NEED_ACTIVITY, `gapn|${b.code}`);
}

type PoolMember = {
	charity: SuggestedCharity;
	activity: ActivityTag | null;
	grants: { funder: string; year: number }[];
	serviceCount: number;
	key: string;
};

/** Illustrative charities with a service location in this borough. Same pool for every focus charity. */
function boroughPool(b: Borough): PoolMember[] {
	const gap = boroughGap(b);
	const locations = fakePointsNear(b.lat, b.lng, POOL_SIZE + 2, ['service'], `collab|${b.code}`, 2.5);
	const used = new Set<string>();
	const uniqueName = (base: (offset: number) => string) => {
		for (let o = 0; ; o++) {
			const name = base(o);
			if (!used.has(name)) {
				used.add(name);
				return name;
			}
		}
	};
	const members: PoolMember[] = [];
	for (let i = 0; i < POOL_SIZE; i++) {
		const key = `collab|${b.code}|${i}`;
		const activity: ActivityTag = gap && i % 7 === 3 ? gap.activity : pick(ACTIVITY_TAGS, `${key}|act`);
		const national = seeded(`${key}|nat`) < 0.2;
		const p = Math.floor(seeded(`${key}|pre`) * PREFIXES.length);
		const name = uniqueName((o) => `${PREFIXES[(p + o) % PREFIXES.length]} ${NOUNS[activity]}${national ? ' UK' : ''}`);
		const extra = Math.floor(seeded(`${key}|nb`) * 3);
		const boroughs = [b.name];
		for (let e = 0; e < extra; e++) {
			const other = pick(LONDON_BOROUGHS, `${key}|ob${e}`).name;
			if (!boroughs.includes(other)) boroughs.push(other);
		}
		members.push({
			key,
			activity,
			charity: {
				id: `demo-${b.code}-${i}`,
				name,
				number: `DEMO-${100000 + Math.floor(seeded(`${key}|num`) * 899999)}`,
				lat: locations[i].lat,
				lng: locations[i].lng,
				boroughs,
				national,
				type: 'charity',
				activityLabel: ACTIVITY_LABELS[activity]
			},
			grants: FUNDERS.filter((f) => seeded(`${key}|g|${f}`) < 0.22).map((funder) => ({
				funder,
				year: 2017 + Math.floor(seeded(`${key}|gy|${funder}`) * 10)
			})),
			serviceCount: 1 + Math.floor(seeded(`${key}|svc`) * 5)
		});
	}
	// Two local hubs per borough: a council for voluntary service and a community foundation.
	const hubs: { type: 'cvs' | 'community_foundation'; noun: string; label: string }[] = [
		{ type: 'cvs', noun: 'Voluntary Action', label: 'Council for voluntary service' },
		{ type: 'community_foundation', noun: 'Community Foundation', label: 'Community foundation' }
	];
	hubs.forEach((h, j) => {
		const key = `collab|${b.code}|hub${j}`;
		const coverage = h.type === 'cvs' ? 1 : 2 + Math.floor(seeded(`${key}|cov`) * 4);
		const boroughs = [b.name];
		for (let e = 1; boroughs.length < coverage && e < 10; e++) {
			const other = pick(LONDON_BOROUGHS, `${key}|ob${e}`).name;
			if (!boroughs.includes(other)) boroughs.push(other);
		}
		const p = Math.floor(seeded(`${key}|pre`) * PREFIXES.length);
		members.push({
			key,
			activity: null,
			charity: {
				id: `demo-${b.code}-hub${j}`,
				name: uniqueName((o) => `${PREFIXES[(p + o) % PREFIXES.length]} ${h.noun}`),
				number: `DEMO-${100000 + Math.floor(seeded(`${key}|num`) * 899999)}`,
				lat: locations[POOL_SIZE + j].lat,
				lng: locations[POOL_SIZE + j].lng,
				boroughs,
				national: false,
				type: h.type,
				activityLabel: h.label
			},
			grants: [],
			serviceCount: 1
		});
	});
	return members;
}

function focusServiceLocation(focusId: string, b: Borough): MapAnchor {
	const [p] = fakePointsNear(b.lat, b.lng, 1, ['service'], `collab|focus|${focusId}|${b.code}`, 1.5);
	return { lat: p.lat, lng: p.lng, label: 'Your nearest listed service' };
}

function reasonsFor(
	m: PoolMember,
	focusId: string,
	focus: FocusProfile,
	b: Borough,
	from: MapAnchor,
	periodYears: number
): Reason[] {
	const reasons: Reason[] = [];
	const meta = REASON_META;

	if (m.charity.type !== 'charity') {
		const navca = m.charity.type === 'cvs';
		const src = navca ? SOURCES.navca : SOURCES.ukcf;
		reasons.push({
			kind: 'local_hub',
			status: 'documented',
			evidence: navca
				? `Council for voluntary service covering ${b.name}. It can broker introductions to local groups.`
				: `Community foundation covering ${m.charity.boroughs.join(', ')}. It can broker introductions to local groups and funders.`,
			sourceLabel: src.label,
			sourceUrl: src.url,
			rawValue: m.charity.boroughs.length,
			rawValueLabel: meta.local_hub.rawValueLabel
		});
		return reasons;
	}

	const activity = m.activity as ActivityTag;
	const focusBoroughNames = focus.boroughs.map((x) => x.name);

	// Same area, different work: complementary activity, working in this borough.
	const pair: ComplementaryPair | undefined = focus.activities.includes(activity)
		? undefined
		: focus.activities.map((a) => complementaryPair(a, activity)).find(Boolean);
	if (pair) {
		const mine = pair.a === activity ? pair.b : pair.a;
		const inCommon = m.charity.boroughs.filter((x) => focusBoroughNames.includes(x));
		reasons.push({
			kind: 'same_area_different_work',
			status: 'calculated',
			evidence: `${focusBoroughNames.includes(b.name) ? `Both declare ${b.name} as an operating area.` : `Declares ${b.name}, the borough you are looking at.`} ${ACTIVITY_LABELS[activity]} is listed as complementary to ${ACTIVITY_LABELS[mine].toLowerCase()}: ${pair.rationale}`,
			sourceLabel: SOURCES.complementary.label,
			sourceUrl: SOURCES.complementary.url,
			rawValue: inCommon.length,
			rawValueLabel: meta.same_area_different_work.rawValueLabel
		});
	}

	// Fills a gap: provides the activity the borough lacks.
	const gap = boroughGap(b);
	if (gap && gap.activity === activity) {
		reasons.push({
			kind: 'fills_gap',
			status: 'calculated',
			evidence: `${gap.need} in ${b.name} is in the top third of London boroughs and ${ACTIVITY_LABELS[activity].toLowerCase()} provision is in the bottom third. This charity lists ${m.serviceCount} service location${m.serviceCount === 1 ? '' : 's'} here.`,
			sourceLabel: SOURCES.provision.label,
			sourceUrl: SOURCES.provision.url,
			rawValue: m.serviceCount,
			rawValueLabel: meta.fills_gap.rawValueLabel
		});
	}

	// Services you could refer to: Open Sessions or CQC style listing near yours (inferred match).
	if (seeded(`${focusId}|${m.key}|ref`) < 0.3) {
		const openSessions = seeded(`${focusId}|${m.key}|refsrc`) < 0.55;
		const src = openSessions ? SOURCES.openSessions : SOURCES.cqc;
		const km = Math.round(distanceKm(from, m.charity) * 10) / 10;
		const confidence = Math.round((0.6 + seeded(`${focusId}|${m.key}|conf`) * 0.35) * 100) / 100;
		const age = pick(AGE_GROUPS, `${m.key}|age`);
		reasons.push({
			kind: 'referral',
			status: 'inferred',
			evidence: `${openSessions ? 'Listed session' : 'Registered service'} "${ACTIVITY_LABELS[activity]} drop-in" is ${km.toFixed(1)} km from your nearest service and serves ${age}. Matched to this charity by ${openSessions ? 'website' : 'name'} (confidence ${confidence.toFixed(2)}).`,
			sourceLabel: src.label,
			sourceUrl: src.url,
			rawValue: km,
			rawValueLabel: meta.referral.rawValueLabel,
			confidence
		});
	}

	// Funded by the same funders within the period.
	const since = yearsSince(periodYears);
	const shared = sharedFunders(focus, m, since);
	if (shared.length) {
		reasons.push({
			kind: 'shared_funders',
			status: 'documented',
			evidence: `Funders in common, ${since}–${CURRENT_YEAR}: ${shared.map((s) => s.funder).join(', ')}.`,
			sourceLabel: SOURCES.grants.label,
			sourceUrl: SOURCES.grants.url,
			rawValue: shared.length,
			rawValueLabel: meta.shared_funders.rawValueLabel
		});
	}

	// Already connected through the board: a count, never names.
	if (seeded(`${focusId}|${m.key}|board`) < 0.12) {
		const count = seeded(`${focusId}|${m.key}|board2`) < 0.25 ? 2 : 1;
		reasons.push({
			kind: 'shared_board',
			status: 'documented',
			evidence: `${count} shared trustee${count === 1 ? '' : 's'} (count only).`,
			sourceLabel: SOURCES.register.label,
			sourceUrl: SOURCES.register.url,
			rawValue: count,
			rawValueLabel: meta.shared_board.rawValueLabel
		});
	}
	return reasons;
}

function sharedFunders(focus: FocusProfile, m: PoolMember, since: number) {
	return FUNDERS.flatMap((funder) => {
		const mine = focus.grants.find((g) => g.funder === funder && g.year >= since);
		const theirs = m.grants.find((g) => g.funder === funder && g.year >= since);
		return mine && theirs ? [{ funder, years: [mine.year, theirs.year].sort() }] : [];
	});
}

/** Collaborate × Funding: a funder that already funded one or both of the pair. */
function warmRouteFor(focus: FocusProfile, m: PoolMember, periodYears: number): WarmRoute | null {
	if (m.charity.type !== 'charity') return null;
	const since = yearsSince(periodYears);
	const [both] = sharedFunders(focus, m, since);
	if (both)
		return {
			scope: 'both',
			funder: both.funder,
			note: `${both.funder} funded both of you (${both.years.join(', ')})`,
			status: 'documented',
			sourceLabel: SOURCES.grants.label,
			sourceUrl: SOURCES.grants.url
		};
	const theirs = m.grants.find((g) => g.year >= since);
	const mine = focus.grants.find((g) => g.year >= since);
	const one = theirs ? { ...theirs, whom: m.charity.name } : mine ? { ...mine, whom: 'you' } : null;
	if (!one) return null;
	return {
		scope: 'one',
		funder: one.funder,
		note: `${one.funder} funded one of you (${one.whom}, ${one.year})`,
		status: 'documented',
		sourceLabel: SOURCES.grants.label,
		sourceUrl: SOURCES.grants.url
	};
}

/** The focus charity's declared operating boroughs and activities (illustrative). */
export async function getFocusOperatingAreas(focusId: string): Promise<{
	boroughs: { code: string; name: string }[];
	activities: { tag: ActivityTag; label: string }[];
	source: string;
	illustrative: boolean;
}> {
	const p = focusProfile(focusId);
	return {
		boroughs: p.boroughs.map((b) => ({ code: b.code, name: b.name })),
		activities: p.activities.map((tag) => ({ tag, label: ACTIVITY_LABELS[tag] })),
		source: 'Declared operating areas',
		illustrative: true
	};
}

/** Suggestions for a focus charity in one borough, grouped by reason. No score, no ranking. */
export async function getCollaborationSuggestions(
	focusId: string,
	query: CollaborationQuery
): Promise<CollaborationResult> {
	const b = boroughByCode(query.borough);
	if (!b) throw new Error(`Unknown borough code: ${query.borough}`);
	const focus = focusProfile(focusId);
	const from = focusServiceLocation(focusId, b);
	const all: Suggestion[] = boroughPool(b)
		.map((m) => ({
			charity: m.charity,
			reasons: reasonsFor(m, focusId, focus, b, from, query.periodYears),
			warmRoute: warmRouteFor(focus, m, query.periodYears),
			illustrative: true
		}))
		.filter((s) => s.reasons.length > 0);
	const gap = boroughGap(b);
	const groups = buildGroups(all, query, {
		fills_gap: gap
			? `${b.name}: ${gap.need.toLowerCase()} high (top third), ${ACTIVITY_LABELS[gap.activity].toLowerCase()} provision low (bottom third) · tertile breaks across London`
			: null
	});
	return {
		focusId,
		borough: { code: b.code, name: b.name },
		periodYears: query.periodYears,
		includeNational: query.includeNational,
		focusServiceLocation: from,
		groups,
		hiddenNational: query.includeNational ? 0 : all.filter((s) => s.charity.national).length,
		illustrative: true
	};
}

/** The complementary activities table, as the future API will publish it. */
export async function getComplementaryActivities() {
	return COMPLEMENTARY_ACTIVITIES.map((p) => ({
		...p,
		aLabel: ACTIVITY_LABELS[p.a],
		bLabel: ACTIVITY_LABELS[p.b]
	}));
}

export { ILLUSTRATIVE };
