import type { LibraryAward, LibraryMeta } from './grant-library.ts';
import { grantOrganisationId } from '../funding/identifiers.ts';
import { opportunityStatus, type Opportunity } from '../funding/opportunities.ts';

export interface FunderRequest { charityId?: string; peerIds: string[] }

export function parseFunderRequest(value: unknown): FunderRequest {
	if (!value || typeof value !== 'object') throw new Error('Provide peerIds from the peer finder.');
	const { charityId, peerIds } = value as FunderRequest;
	const validId = (id: unknown): id is string =>
		typeof id === 'string' && /^[A-Za-z0-9][A-Za-z0-9:_.\/-]{0,159}$/.test(id);
	if (charityId !== undefined && !validId(charityId)) throw new Error('Invalid charityId.');
	if (!Array.isArray(peerIds) || !peerIds.length || peerIds.length > 30 || !peerIds.every(validId))
		throw new Error('Provide 1–30 organisation identifiers in peerIds.');
	const target = charityId === undefined ? undefined : grantOrganisationId(charityId);
	const unique = [...new Set(peerIds.map(grantOrganisationId))].filter((id) => id !== target);
	if (!unique.length) throw new Error('Provide at least one peer other than the target charity.');
	return { charityId: target, peerIds: unique };
}

export async function recommendFunders(
	db: D1Database,
	input: FunderRequest,
	opportunities: Opportunity[],
	now = new Date(),
	candidateLimit = 5
) {
	if (!Number.isInteger(candidateLimit) || candidateLimit < 1 || candidateLimit > 300)
		throw new Error('Invalid candidate limit.');
	const { charityId, peerIds } = parseFunderRequest(input);
	let stored: { value: string } | null;
	try {
		stored = await db.prepare("SELECT value FROM grant_library_meta WHERE key='active'").first();
	} catch (error) {
		if (String(error).includes('no such table')) return null;
		throw error;
	}
	if (!stored) return null;
	const meta = JSON.parse(stored.value) as LibraryMeta;
	if (!/^grant_library_[a-f0-9]{16}$/.test(meta.table)) throw new Error('Invalid funding snapshot.');
	const cutoff = new Date(`${meta.observedThrough}T00:00:00Z`);
	cutoff.setUTCDate(cutoff.getUTCDate() + 1);
	const end = cutoff.toISOString().slice(0, 10);
	cutoff.setUTCFullYear(cutoff.getUTCFullYear() - 5);
	const start = cutoff.toISOString().slice(0, 10);
	const table = meta.table;
	const placeholders = peerIds.map(() => '?').join(',') || 'NULL';
	const condition = `recipient_id IN (${placeholders}) AND currency='GBP' AND award_date >= ? AND award_date < ?`;
	const bindings = [...peerIds, start, end];
	const [coverage, rows] = await Promise.all([
		db.prepare(`SELECT DISTINCT recipient_id FROM ${table} WHERE ${condition}`)
			.bind(...bindings).all<{ recipient_id: string }>(),
		db.prepare(`WITH awards AS (
			SELECT a.*, ROW_NUMBER() OVER (
				PARTITION BY funder_id, recipient_id ORDER BY award_date DESC, id
			) AS position FROM ${table} a WHERE ${condition}
			${charityId ? `AND NOT EXISTS (SELECT 1 FROM ${table} old WHERE old.recipient_id=? AND old.funder_id=a.funder_id)` : ''}
		), relationships AS (SELECT * FROM awards WHERE position=1),
		ranked AS (
			SELECT funder_id, COUNT(*) AS peer_count, MAX(award_date) AS latest
			FROM relationships GROUP BY funder_id
			ORDER BY peer_count DESC, latest DESC, funder_id LIMIT ?
		)
		SELECT r.*, ranked.peer_count FROM relationships r JOIN ranked USING(funder_id)
		ORDER BY ranked.peer_count DESC, ranked.latest DESC, r.funder_id, r.award_date DESC, r.id`)
			.bind(...bindings, ...(charityId ? [charityId] : []), candidateLimit)
			.all<LibraryAward & { peer_count: number }>()
	]);
	type Recommendation = {
		funderId: string; funderName: string; peerCount: number;
		evidence: LibraryAward[];
		opportunities: (Opportunity & { currentStatus: ReturnType<typeof opportunityStatus> })[];
	};
	const funders = new Map<string, Recommendation>();
	for (const award of rows.results) {
		if (!funders.has(award.funder_id)) funders.set(award.funder_id, {
			funderId: award.funder_id, funderName: award.funder_name, peerCount: award.peer_count,
			evidence: [], opportunities: opportunities.filter((p) => p.funderId === award.funder_id)
				.map((p) => ({ ...p, currentStatus: opportunityStatus(p, now) }))
		});
		funders.get(award.funder_id)!.evidence.push(award);
	}
	return {
		charityId: charityId ?? null, peerIds,
		matchedPeerIds: coverage.results.map((r) => r.recipient_id).sort(),
		observedThrough: meta.observedThrough, lookbackYears: 5,
		checkedAt: now.toISOString(),
		existingFundersExcluded: Boolean(charityId),
		scoreMeaning: 'One vote per supported peer; repeat grants do not add votes. Not a funding probability.',
		attribution: meta.attribution,
		funders: [...funders.values()]
	};
}

export type FunderResult = NonNullable<Awaited<ReturnType<typeof recommendFunders>>>;
