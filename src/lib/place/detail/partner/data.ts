/**
 * Partnership profile (first-party data, later phase): the shapes the future D1-backed API will
 * use, plus ILLUSTRATIVE stand-ins for each call. Components import only from here, so the fake
 * functions can be swapped for `fetch` calls without touching the UI.
 *
 * Planned endpoints (Worker + D1, audit row on every write; magic link via the EMAIL binding):
 *   GET  /api/place/partner/:charityId                       -> PartnerProfile
 *   PUT  /api/place/partner/:charityId                       PartnerProfileUpdate -> PartnerProfile
 *   POST /api/place/partner/:charityId/claim                 { email } -> MagicLinkRequest
 *   POST /api/place/partner/:charityId/claim/verify          { token } -> ClaimSession
 *   GET  /api/place/partner/:charityId/declared-areas        -> DeclaredAreas
 *   GET  /api/place/partner/:charityId/relationships         -> InferredRelationship[]
 *   PUT  /api/place/partner/:charityId/relationships/:edgeId { verdict } -> RelationshipReview
 */
import { ILLUSTRATIVE, seeded } from '#lib/place/fake.js';
import { LONDON_BOROUGHS } from '#lib/place/boroughs.js';
import type { CharityRef, Provenance } from '#lib/place/types.js';

/* ------------------------------------------------------------------ vocabularies */

export type TagOption = { id: string; label: string };

/** Controlled vocabulary for resources a charity can offer or needs. Free tags are allowed too. */
export const RESOURCE_TAGS: TagOption[] = [
	{ id: 'meeting_space', label: 'Meeting or event space' },
	{ id: 'office_space', label: 'Office or desk space' },
	{ id: 'kitchen_food_storage', label: 'Kitchen or food storage' },
	{ id: 'volunteers', label: 'Volunteers' },
	{ id: 'specialist_staff_time', label: 'Specialist staff time' },
	{ id: 'training', label: 'Training' },
	{ id: 'safeguarding', label: 'Safeguarding expertise' },
	{ id: 'bid_writing', label: 'Fundraising and bid writing' },
	{ id: 'finance_hr', label: 'Finance or HR support' },
	{ id: 'data_evaluation', label: 'Data and evaluation' },
	{ id: 'digital_skills', label: 'IT or digital skills' },
	{ id: 'interpreting', label: 'Translation and interpreting' },
	{ id: 'transport', label: 'Transport or minibus' },
	{ id: 'equipment_loan', label: 'Equipment to lend' },
	{ id: 'referral_routes', label: 'Referral routes' },
	{ id: 'community_outreach', label: 'Outreach in community languages' }
];

/** Controlled vocabulary for partnership interests. */
export const INTEREST_TAGS: TagOption[] = [
	{ id: 'joint_delivery', label: 'Joint delivery of services' },
	{ id: 'referral_pathways', label: 'Referral pathways' },
	{ id: 'shared_premises', label: 'Sharing premises' },
	{ id: 'joint_funding_bids', label: 'Joint funding bids' },
	{ id: 'volunteer_sharing', label: 'Sharing volunteers' },
	{ id: 'peer_learning', label: 'Peer learning and mentoring' },
	{ id: 'shared_back_office', label: 'Shared back-office services' },
	{ id: 'expansion_partner', label: 'A local partner for working in a new area' },
	{ id: 'closer_structures', label: 'Exploring closer structures (federation or merger)' }
];

/* ------------------------------------------------------------------ profile shapes */

/** Vocabulary tag ids, free tags the charity typed, and free text. */
export type TagSet = { tags: string[]; custom_tags: string[]; notes: string };

export type ClaimStatus = 'unclaimed' | 'link_requested' | 'verified';

export type ClaimState = {
	email: string;
	status: ClaimStatus;
	requested_at: string | null;
	verified_at: string | null;
};

export type RelationshipVerdict = 'confirmed' | 'rejected' | 'not_sure';

/** Everything a charity administrator can declare. Stored as a browser draft in this preview. */
export type PartnerProfileDraft = {
	version: 1;
	charity_id: string;
	claim: ClaimState;
	/** London borough codes (ONS LAD 2021) where the charity says it delivers services. */
	operating_areas: { codes: string[]; notes: string };
	resources_offered: TagSet;
	resources_needed: TagSet;
	/** Partnership interests; `notes` also holds expansion intentions. */
	partnership_interests: TagSet;
	/** Verdict per relationship edge id. Edges without an entry are not reviewed yet. */
	relationship_reviews: Record<string, RelationshipVerdict>;
	introductions: { consent: boolean };
	updated_at: string | null;
};

/** One accountable change, written by the Worker next to every D1 write. */
export type AuditEntry = {
	at: string;
	/** The verified email that made the change (shown only to the charity itself). */
	actor: string;
	field: keyof Omit<PartnerProfileDraft, 'version' | 'charity_id' | 'claim' | 'updated_at'>;
	action: 'set' | 'add' | 'remove' | 'review';
	detail?: string;
};

/** What the server will hold for a claimed charity. Always shown to others as "Self-declared". */
export type PartnerProfile = Omit<PartnerProfileDraft, 'version' | 'claim'> & {
	claimed: boolean;
	self_declared: true;
	audit: AuditEntry[];
};

export type PartnerProfileUpdate = Partial<
	Pick<
		PartnerProfileDraft,
		| 'operating_areas'
		| 'resources_offered'
		| 'resources_needed'
		| 'partnership_interests'
		| 'relationship_reviews'
		| 'introductions'
	>
>;

/* ------------------------------------------------------------------ claim (magic link) */

export type MagicLinkRequest = {
	charity_id: string;
	email: string;
	/** `preview_not_sent` in this preview: no email leaves the browser. */
	delivery: 'preview_not_sent' | 'sent';
	requested_at: string;
	expires_at: string;
};

export type ClaimSession = { charity_id: string; email: string; verified_at: string };

const LINK_LIFETIME_MS = 15 * 60 * 1000;

/** Preview: validates and returns a request record. Nothing is sent and nothing leaves the browser. */
export async function requestMagicLink(
	charityId: string,
	email: string,
	now: Date = new Date()
): Promise<MagicLinkRequest> {
	const trimmed = email.trim();
	if (!EMAIL_PATTERN.test(trimmed))
		throw new Error('Enter an email address like name@example.org.');
	return {
		charity_id: charityId,
		email: trimmed,
		delivery: 'preview_not_sent',
		requested_at: now.toISOString(),
		expires_at: new Date(now.getTime() + LINK_LIFETIME_MS).toISOString()
	};
}

/** Preview: stands in for opening the emailed link. Any request is accepted. */
export async function verifyMagicLink(
	request: Pick<MagicLinkRequest, 'charity_id' | 'email'>,
	now: Date = new Date()
): Promise<ClaimSession> {
	return { charity_id: request.charity_id, email: request.email, verified_at: now.toISOString() };
}

export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/* ------------------------------------------------------------------ declared operating areas */

export type DeclaredAreas = {
	charity_id: string;
	/** Borough codes from the register's area of operation. `null` means no data, not "none". */
	codes: string[] | null;
	provenance: Provenance;
	illustrative: boolean;
};

/** Illustrative: the borough nearest the charity's location (if known) plus a few seeded others. */
export async function getDeclaredOperatingAreas(charity: CharityRef): Promise<DeclaredAreas> {
	const base = { charity_id: charity.id, provenance: ILLUSTRATIVE, illustrative: true };
	if (seeded(`${charity.id}:areas`) < 0.12) return { ...base, codes: null };

	const picked = new Set<string>();
	if (typeof charity.lat === 'number' && typeof charity.lng === 'number') {
		picked.add(nearestBorough(charity.lat, charity.lng));
	}
	const extra = Math.floor(seeded(`${charity.id}:areas:n`) * 4);
	for (let i = 0; picked.size < extra + 1 && i < 20; i++) {
		const index = Math.floor(seeded(`${charity.id}:areas:${i}`) * LONDON_BOROUGHS.length);
		picked.add(LONDON_BOROUGHS[index].code);
	}
	return { ...base, codes: LONDON_BOROUGHS.map((b) => b.code).filter((c) => picked.has(c)) };
}

function nearestBorough(lat: number, lng: number): string {
	let best = LONDON_BOROUGHS[0];
	let bestDistance = Infinity;
	for (const b of LONDON_BOROUGHS) {
		const dLat = b.lat - lat;
		const dLng = (b.lng - lng) * Math.cos((lat * Math.PI) / 180);
		const distance = dLat * dLat + dLng * dLng;
		if (distance < bestDistance) {
			best = b;
			bestDistance = distance;
		}
	}
	return best.code;
}

/* ------------------------------------------------------------------ inferred relationships */

export type RelationshipType = 'shared_trustees' | 'common_funder' | 'service_complementarity';

/** Network edge awaiting review. Counts only: never trustee names or IDs. */
export type InferredRelationship = {
	id: string;
	source_id: string;
	target: { id: string; name: string; borough: string | null };
	type: RelationshipType;
	/** `calculated` = counted from register or grant data; `inferred` = a pattern, not a documented link. */
	status: 'calculated' | 'inferred';
	/** The count behind the edge. `null` means no data (distinct from zero). */
	count: number | null;
	evidence: string;
	provenance: Provenance;
	illustrative: boolean;
};

export const RELATIONSHIP_TYPE_LABEL: Record<RelationshipType, string> = {
	shared_trustees: 'Shared trustees',
	common_funder: 'Funders in common',
	service_complementarity: 'Complementary services nearby'
};

const EVIDENCE: Record<RelationshipType, string> = {
	shared_trustees:
		'Counted from current trustee appointments on the register extract date. Counts only; no names or IDs.',
	common_funder: 'Both charities received grants from the same funders in the last five years.',
	service_complementarity:
		'Listed services in the same borough fall under categories that often work together.'
};

const STATUS_BY_TYPE: Record<RelationshipType, InferredRelationship['status']> = {
	shared_trustees: 'calculated',
	common_funder: 'calculated',
	service_complementarity: 'inferred'
};

/** Illustrative edges to placeholder organisations ("Example charity A", ...), never real names. */
export async function getInferredRelationships(
	charity: CharityRef
): Promise<InferredRelationship[]> {
	const types: RelationshipType[] = ['shared_trustees', 'common_funder', 'service_complementarity'];
	const total = 3 + Math.floor(seeded(`${charity.id}:edges`) * 3);
	const edges: InferredRelationship[] = [];
	for (let i = 0; i < total; i++) {
		const type = types[Math.floor(seeded(`${charity.id}:edge:${i}:type`) * types.length)];
		const r = seeded(`${charity.id}:edge:${i}:count`);
		const max = type === 'shared_trustees' ? 3 : type === 'common_funder' ? 4 : 6;
		const borough =
			LONDON_BOROUGHS[
				Math.floor(seeded(`${charity.id}:edge:${i}:borough`) * LONDON_BOROUGHS.length)
			];
		const letter = String.fromCharCode(65 + i);
		edges.push({
			id: `${charity.id}:example-${letter.toLowerCase()}:${type}`,
			source_id: charity.id,
			target: {
				id: `example-${letter.toLowerCase()}`,
				name: `Example charity ${letter}`,
				borough: borough.name
			},
			type,
			status: STATUS_BY_TYPE[type],
			count: type === 'service_complementarity' && r < 0.25 ? null : 1 + Math.floor(r * max),
			evidence: EVIDENCE[type],
			provenance: ILLUSTRATIVE,
			illustrative: true
		});
	}
	return edges;
}
