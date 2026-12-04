import { describe, expect, it } from 'vitest';
import { INTEREST_TAGS, RESOURCE_TAGS } from './data.js';
import {
	addCustomTag,
	areaChanges,
	clearDraft,
	draftKey,
	emptyDraft,
	fingerprint,
	isValidEmail,
	loadDraft,
	parseDraft,
	relationshipCountText,
	removeCustomTag,
	reviewCounts,
	saveDraft,
	setVerdict,
	sortCodes,
	toggleCode,
	toggleTag,
	type StorageLike
} from './logic.js';

function memoryStorage(): StorageLike & { data: Map<string, string> } {
	const data = new Map<string, string>();
	return {
		data,
		getItem: (k) => data.get(k) ?? null,
		setItem: (k, v) => void data.set(k, v),
		removeItem: (k) => void data.delete(k)
	};
}

const blocked: StorageLike = {
	getItem: () => {
		throw new Error('SecurityError');
	},
	setItem: () => {
		throw new Error('QuotaExceededError');
	},
	removeItem: () => {
		throw new Error('SecurityError');
	}
};

describe('draft storage', () => {
	it('saves and loads a draft keyed by charity id', () => {
		const storage = memoryStorage();
		const draft = emptyDraft('ew-123', ['E09000012']);
		draft.introductions.consent = true;
		const savedAt = saveDraft(storage, draft, new Date('2026-12-04T10:00:00Z'));
		expect(savedAt).toBe('2026-12-04T10:00:00.000Z');
		expect([...storage.data.keys()]).toEqual([draftKey('ew-123')]);

		const { draft: loaded, available } = loadDraft(storage, 'ew-123');
		expect(available).toBe(true);
		expect(loaded?.introductions.consent).toBe(true);
		expect(loaded?.operating_areas.codes).toEqual(['E09000012']);
		expect(loaded?.updated_at).toBe('2026-12-04T10:00:00.000Z');
		expect(loadDraft(storage, 'ew-999').draft).toBeNull();
	});

	it('survives blocked or missing storage', () => {
		expect(loadDraft(blocked, 'x')).toEqual({ draft: null, available: false });
		expect(saveDraft(blocked, emptyDraft('x', null))).toBeNull();
		expect(clearDraft(blocked, 'x')).toBe(false);
		expect(loadDraft(null, 'x')).toEqual({ draft: null, available: false });
		expect(saveDraft(null, emptyDraft('x', null))).toBeNull();
	});

	it('clears a stored draft', () => {
		const storage = memoryStorage();
		saveDraft(storage, emptyDraft('a', null));
		expect(clearDraft(storage, 'a')).toBe(true);
		expect(storage.data.size).toBe(0);
	});

	it('ignores the save time when fingerprinting', () => {
		const a = emptyDraft('a', null);
		const b = { ...a, updated_at: '2026-12-04T10:00:00.000Z' };
		expect(fingerprint(a)).toBe(fingerprint(b));
		expect(fingerprint(a)).not.toBe(fingerprint({ ...a, introductions: { consent: true } }));
	});
});

describe('parseDraft', () => {
	it('rejects garbage, other versions and drafts for another charity', () => {
		expect(parseDraft(null, 'a')).toBeNull();
		expect(parseDraft('not json', 'a')).toBeNull();
		expect(parseDraft('[]', 'a')).toBeNull();
		expect(parseDraft(JSON.stringify({ ...emptyDraft('a', null), version: 2 }), 'a')).toBeNull();
		expect(parseDraft(JSON.stringify(emptyDraft('b', null)), 'a')).toBeNull();
	});

	it('drops unknown boroughs, verdicts and claim states', () => {
		const raw = JSON.stringify({
			version: 1,
			charity_id: 'a',
			claim: { email: 'x@y.org', status: 'hacked' },
			operating_areas: { codes: ['E09000033', 'NOPE', 'E09000001', 'E09000033'], notes: 7 },
			resources_offered: {
				tags: ['volunteers', 3],
				custom_tags: ['  Hall   hire  ', ''],
				notes: 'Hall'
			},
			relationship_reviews: { e1: 'confirmed', e2: 'maybe' },
			introductions: { consent: 'yes' }
		});
		const draft = parseDraft(raw, 'a');
		expect(draft?.claim).toEqual({
			email: 'x@y.org',
			status: 'unclaimed',
			requested_at: null,
			verified_at: null
		});
		expect(draft?.operating_areas).toEqual({ codes: ['E09000001', 'E09000033'], notes: '' });
		expect(draft?.resources_offered).toEqual({
			tags: ['volunteers'],
			custom_tags: ['Hall hire'],
			notes: 'Hall'
		});
		expect(draft?.resources_needed).toEqual({ tags: [], custom_tags: [], notes: '' });
		expect(draft?.relationship_reviews).toEqual({ e1: 'confirmed' });
		expect(draft?.introductions.consent).toBe(false);
	});
});

describe('emptyDraft', () => {
	it('starts from the declared areas, or none when there is no data', () => {
		expect(emptyDraft('a', ['E09000033', 'E09000001']).operating_areas.codes).toEqual([
			'E09000001',
			'E09000033'
		]);
		expect(emptyDraft('a', null).operating_areas.codes).toEqual([]);
		expect(emptyDraft('a', null).introductions.consent).toBe(false);
	});
});

describe('email', () => {
	it('accepts plain addresses and rejects incomplete ones', () => {
		expect(isValidEmail(' manager@charity.org.uk ')).toBe(true);
		expect(isValidEmail('manager@charity')).toBe(false);
		expect(isValidEmail('manager charity.org')).toBe(false);
		expect(isValidEmail('')).toBe(false);
	});
});

describe('tags', () => {
	const empty = { tags: [], custom_tags: [], notes: '' };

	it('toggles vocabulary tags', () => {
		const on = toggleTag(empty, 'volunteers');
		expect(on.tags).toEqual(['volunteers']);
		expect(toggleTag(on, 'volunteers').tags).toEqual([]);
	});

	it('adds free tags once, ignoring case and spacing', () => {
		const first = addCustomTag(empty, '  Hall   hire ', RESOURCE_TAGS);
		expect(first).toEqual({ set: { ...empty, custom_tags: ['Hall hire'] }, added: true });
		expect(addCustomTag(first.set, 'hall HIRE', RESOURCE_TAGS).added).toBe(false);
		expect(addCustomTag(first.set, '   ', RESOURCE_TAGS).added).toBe(false);
		expect(removeCustomTag(first.set, 'Hall hire').custom_tags).toEqual([]);
	});

	it('maps text that matches the vocabulary onto the vocabulary tag', () => {
		const { set, added } = addCustomTag(empty, 'volunteers', RESOURCE_TAGS);
		expect(added).toBe(true);
		expect(set).toEqual({ ...empty, tags: ['volunteers'] });
		expect(addCustomTag(set, 'Volunteers', RESOURCE_TAGS).added).toBe(false);
		expect(addCustomTag(empty, 'Referral pathways', INTEREST_TAGS).set.tags).toEqual([
			'referral_pathways'
		]);
	});
});

describe('operating areas', () => {
	it('keeps codes unique and in borough order', () => {
		expect(sortCodes(['E09000033', 'E09000001', 'E09000033'])).toEqual(['E09000001', 'E09000033']);
		expect(toggleCode(['E09000033'], 'E09000001')).toEqual(['E09000001', 'E09000033']);
		expect(toggleCode(['E09000001', 'E09000033'], 'E09000001')).toEqual(['E09000033']);
	});

	it('reports additions and removals against the register list', () => {
		expect(areaChanges(['E09000001', 'E09000012'], ['E09000012', 'E09000030'])).toEqual({
			added: ['E09000030'],
			removed: ['E09000001']
		});
		expect(areaChanges(null, ['E09000030'])).toEqual({ added: ['E09000030'], removed: [] });
	});
});

describe('relationship reviews', () => {
	const edges = [
		{ id: 'e1', type: 'shared_trustees' as const },
		{ id: 'e2', type: 'common_funder' as const },
		{ id: 'e3', type: 'service_complementarity' as const }
	] as Parameters<typeof reviewCounts>[0];

	it('counts verdicts for listed edges only', () => {
		expect(reviewCounts(edges, { e1: 'confirmed', e3: 'not_sure', gone: 'rejected' })).toEqual({
			confirmed: 1,
			rejected: 0,
			not_sure: 1,
			unreviewed: 1
		});
	});

	it('sets and clears a verdict', () => {
		const once = setVerdict({}, 'e1', 'rejected');
		expect(once).toEqual({ e1: 'rejected' });
		expect(setVerdict(once, 'e1', null)).toEqual({});
	});

	it('shows counts with their noun and missing counts as No data', () => {
		expect(relationshipCountText({ type: 'shared_trustees', count: 1 })).toBe('1 shared trustee');
		expect(relationshipCountText({ type: 'common_funder', count: 3 })).toBe('3 funders in common');
		expect(relationshipCountText({ type: 'service_complementarity', count: null })).toBe('No data');
		expect(relationshipCountText({ type: 'service_complementarity', count: 0 })).toBe(
			'0 complementary services'
		);
	});
});
