/**
 * Pure helpers for the Partnership profile preview: the browser draft (localStorage, keyed by
 * charity id, every access wrapped in try/catch), tag editing, area corrections and review counts.
 */
import { LONDON_BOROUGHS } from '#lib/place/boroughs.js';
import {
	EMAIL_PATTERN,
	type ClaimStatus,
	type InferredRelationship,
	type PartnerProfileDraft,
	type RelationshipVerdict,
	type TagOption,
	type TagSet
} from './data.js';

export type StorageLike = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

const KEY_PREFIX = 'cpf_place_partner_draft_v1:';
const BOROUGH_CODES = new Set(LONDON_BOROUGHS.map((b) => b.code));
const VERDICTS: RelationshipVerdict[] = ['confirmed', 'rejected', 'not_sure'];
const CLAIM_STATUSES: ClaimStatus[] = ['unclaimed', 'link_requested', 'verified'];
const MAX_TAG_LENGTH = 40;
const MAX_NOTES_LENGTH = 2000;

export function draftKey(charityId: string): string {
	return KEY_PREFIX + charityId;
}

/** The browser's localStorage, or null when it is missing or blocked (private mode, SSR). */
export function browserStorage(): StorageLike | null {
	try {
		return typeof globalThis.localStorage === 'undefined' ? null : globalThis.localStorage;
	} catch {
		return null;
	}
}

const emptyTags = (): TagSet => ({ tags: [], custom_tags: [], notes: '' });

/** A fresh draft that starts from the register's declared areas (or none when there is no data). */
export function emptyDraft(charityId: string, declaredCodes: string[] | null): PartnerProfileDraft {
	return {
		version: 1,
		charity_id: charityId,
		claim: { email: '', status: 'unclaimed', requested_at: null, verified_at: null },
		operating_areas: { codes: sortCodes(declaredCodes ?? []), notes: '' },
		resources_offered: emptyTags(),
		resources_needed: emptyTags(),
		partnership_interests: emptyTags(),
		relationship_reviews: {},
		introductions: { consent: false },
		updated_at: null
	};
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
	typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown, max = MAX_NOTES_LENGTH) => (typeof v === 'string' ? v.slice(0, max) : '');
const strOrNull = (v: unknown) => (typeof v === 'string' ? v : null);
const strings = (v: unknown) =>
	Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];

function parseTags(v: unknown): TagSet {
	if (!isRecord(v)) return emptyTags();
	return {
		tags: [...new Set(strings(v.tags))],
		custom_tags: [...new Set(strings(v.custom_tags).map(normaliseTag).filter(Boolean))],
		notes: str(v.notes)
	};
}

/**
 * Read a stored draft defensively. Returns null for missing, unreadable or foreign drafts;
 * drops unknown borough codes and verdicts rather than failing.
 */
export function parseDraft(raw: string | null, charityId: string): PartnerProfileDraft | null {
	if (!raw) return null;
	let data: unknown;
	try {
		data = JSON.parse(raw);
	} catch {
		return null;
	}
	if (!isRecord(data) || data.version !== 1 || data.charity_id !== charityId) return null;

	const claim = isRecord(data.claim) ? data.claim : {};
	const status = CLAIM_STATUSES.includes(claim.status as ClaimStatus)
		? (claim.status as ClaimStatus)
		: 'unclaimed';
	const areas = isRecord(data.operating_areas) ? data.operating_areas : {};
	const reviews: Record<string, RelationshipVerdict> = {};
	if (isRecord(data.relationship_reviews)) {
		for (const [id, verdict] of Object.entries(data.relationship_reviews)) {
			if (VERDICTS.includes(verdict as RelationshipVerdict))
				reviews[id] = verdict as RelationshipVerdict;
		}
	}
	const intro = isRecord(data.introductions) ? data.introductions : {};

	return {
		version: 1,
		charity_id: charityId,
		claim: {
			email: str(claim.email, 254),
			status,
			requested_at: strOrNull(claim.requested_at),
			verified_at: strOrNull(claim.verified_at)
		},
		operating_areas: {
			codes: sortCodes(strings(areas.codes).filter((c) => BOROUGH_CODES.has(c))),
			notes: str(areas.notes)
		},
		resources_offered: parseTags(data.resources_offered),
		resources_needed: parseTags(data.resources_needed),
		partnership_interests: parseTags(data.partnership_interests),
		relationship_reviews: reviews,
		introductions: { consent: intro.consent === true },
		updated_at: strOrNull(data.updated_at)
	};
}

export type LoadResult = { draft: PartnerProfileDraft | null; available: boolean };

export function loadDraft(storage: StorageLike | null, charityId: string): LoadResult {
	if (!storage) return { draft: null, available: false };
	try {
		return { draft: parseDraft(storage.getItem(draftKey(charityId)), charityId), available: true };
	} catch {
		return { draft: null, available: false };
	}
}

/** Returns the time it was saved, or null when the browser refused (blocked or full storage). */
export function saveDraft(
	storage: StorageLike | null,
	draft: PartnerProfileDraft,
	now: Date = new Date()
): string | null {
	if (!storage) return null;
	const updated_at = now.toISOString();
	try {
		storage.setItem(draftKey(draft.charity_id), JSON.stringify({ ...draft, updated_at }));
		return updated_at;
	} catch {
		return null;
	}
}

export function clearDraft(storage: StorageLike | null, charityId: string): boolean {
	if (!storage) return false;
	try {
		storage.removeItem(draftKey(charityId));
		return true;
	} catch {
		return false;
	}
}

/** Compares drafts while ignoring the save time, so an unchanged draft is not written again. */
export function fingerprint(draft: PartnerProfileDraft): string {
	return JSON.stringify({ ...draft, updated_at: null });
}

export function isValidEmail(value: string): boolean {
	return EMAIL_PATTERN.test(value.trim());
}

/* ------------------------------------------------------------------ tags */

export function normaliseTag(value: string): string {
	return value.replace(/\s+/g, ' ').trim().slice(0, MAX_TAG_LENGTH);
}

export function toggleTag(set: TagSet, id: string): TagSet {
	const tags = set.tags.includes(id) ? set.tags.filter((t) => t !== id) : [...set.tags, id];
	return { ...set, tags };
}

/**
 * Add a free tag. Text matching a vocabulary label selects that vocabulary tag instead, and
 * duplicates (ignoring case) are skipped. `added` is false when nothing changed.
 */
export function addCustomTag(
	set: TagSet,
	value: string,
	vocabulary: TagOption[]
): { set: TagSet; added: boolean } {
	const tag = normaliseTag(value);
	if (!tag) return { set, added: false };
	const lower = tag.toLowerCase();
	const known = vocabulary.find((o) => o.label.toLowerCase() === lower || o.id === lower);
	if (known) {
		if (set.tags.includes(known.id)) return { set, added: false };
		return { set: { ...set, tags: [...set.tags, known.id] }, added: true };
	}
	if (set.custom_tags.some((t) => t.toLowerCase() === lower)) return { set, added: false };
	return { set: { ...set, custom_tags: [...set.custom_tags, tag] }, added: true };
}

export function removeCustomTag(set: TagSet, value: string): TagSet {
	return { ...set, custom_tags: set.custom_tags.filter((t) => t !== value) };
}

/** Number of tags chosen in a set (vocabulary plus free tags). */
export function tagCount(set: TagSet): number {
	return set.tags.length + set.custom_tags.length;
}

/* ------------------------------------------------------------------ operating areas */

const BOROUGH_ORDER = new Map(LONDON_BOROUGHS.map((b, i) => [b.code, i]));

export function sortCodes(codes: string[]): string[] {
	return [...new Set(codes)].sort(
		(a, b) => (BOROUGH_ORDER.get(a) ?? 99) - (BOROUGH_ORDER.get(b) ?? 99)
	);
}

export function toggleCode(codes: string[], code: string): string[] {
	return codes.includes(code) ? codes.filter((c) => c !== code) : sortCodes([...codes, code]);
}

/** Boroughs added to and removed from the register's list. With no register data, all are added. */
export function areaChanges(
	declared: string[] | null,
	selected: string[]
): { added: string[]; removed: string[] } {
	const base = new Set(declared ?? []);
	const now = new Set(selected);
	return {
		added: sortCodes(selected.filter((c) => !base.has(c))),
		removed: sortCodes((declared ?? []).filter((c) => !now.has(c)))
	};
}

export function boroughName(code: string): string {
	return LONDON_BOROUGHS.find((b) => b.code === code)?.name ?? code;
}

/* ------------------------------------------------------------------ relationship reviews */

export type ReviewCounts = Record<RelationshipVerdict | 'unreviewed', number>;

/** Counts verdicts for the edges shown now; verdicts for edges no longer listed are ignored. */
export function reviewCounts(
	edges: InferredRelationship[],
	reviews: Record<string, RelationshipVerdict>
): ReviewCounts {
	const counts: ReviewCounts = { confirmed: 0, rejected: 0, not_sure: 0, unreviewed: 0 };
	for (const edge of edges) counts[reviews[edge.id] ?? 'unreviewed']++;
	return counts;
}

export function setVerdict(
	reviews: Record<string, RelationshipVerdict>,
	edgeId: string,
	verdict: RelationshipVerdict | null
): Record<string, RelationshipVerdict> {
	const next = { ...reviews };
	if (verdict === null) delete next[edgeId];
	else next[edgeId] = verdict;
	return next;
}

const COUNT_NOUN: Record<InferredRelationship['type'], [string, string]> = {
	shared_trustees: ['shared trustee', 'shared trustees'],
	common_funder: ['funder in common', 'funders in common'],
	service_complementarity: ['complementary service', 'complementary services']
};

/** "2 shared trustees", or "No data" when the count is missing (never shown as zero). */
export function relationshipCountText(edge: Pick<InferredRelationship, 'type' | 'count'>): string {
	if (edge.count === null) return 'No data';
	const [one, many] = COUNT_NOUN[edge.type];
	return `${edge.count.toLocaleString('en-GB')} ${edge.count === 1 ? one : many}`;
}
