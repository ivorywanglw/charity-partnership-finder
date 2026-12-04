import { validateConditions, type ProgrammeConditions } from './programme-conditions.ts';
const isDate = (value: unknown): value is string =>
	typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
	Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;

/** Programme-level facts reviewed against an official source; not scraped predictions. */
export interface Opportunity {
	id: string;
	funderId: string;
	funderName?: string;
	title: string;
	status: 'open' | 'closed' | 'upcoming' | 'unknown';
	amount: string;
	eligibility: string;
	sourceUrl: string;
	reviewedAt: string;
	reviewWithinDays: number;
	deadlineAt: string | null;
	/** Hash of visible source text (or PDF bytes), captured after review. */
	sourceSha256: string | null;
	conditions?: ProgrammeConditions;
}

export function validateOpportunities(raw: unknown): Opportunity[] {
	if (!Array.isArray(raw)) throw new Error('Opportunities must be an array.');
	const ids = new Set<string>();
	for (const p of raw) {
		if (!p || typeof p !== 'object') throw new Error('Invalid opportunity.');
		for (const key of ['id', 'funderId', 'title', 'amount', 'eligibility']) {
			if (typeof p[key] !== 'string' || !p[key].trim()) throw new Error(`Missing ${key}.`);
		}
		if (ids.has(p.id)) throw new Error(`Duplicate opportunity ${p.id}.`);
		ids.add(p.id);
		if (p.funderName !== undefined && (typeof p.funderName !== 'string' || !p.funderName.trim()))
			throw new Error('Invalid funder name.');
		if (!['open', 'closed', 'upcoming', 'unknown'].includes(p.status))
			throw new Error('Invalid status.');
		if (!isDate(p.reviewedAt)) throw new Error('Invalid review date.');
		if (!Number.isInteger(p.reviewWithinDays) || p.reviewWithinDays < 1 || p.reviewWithinDays > 30)
			throw new Error('Review interval must be 1–30 days.');
		if (typeof p.sourceUrl !== 'string' || new URL(p.sourceUrl).protocol !== 'https:')
			throw new Error('An official HTTPS source URL is required.');
		if (
			p.deadlineAt !== null &&
			(typeof p.deadlineAt !== 'string' ||
				!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/.test(p.deadlineAt) ||
				!isDate(p.deadlineAt.slice(0, 10)) ||
				!Number.isFinite(Date.parse(p.deadlineAt)))
		)
			throw new Error('Deadline must be a UTC timestamp or null.');
		if (p.sourceSha256 !== null && !/^[a-f0-9]{64}$/.test(p.sourceSha256))
			throw new Error('Invalid source hash.');
		if (p.conditions !== undefined) validateConditions(p.conditions);
	}
	return raw as Opportunity[];
}

export type OpportunityStatus = Opportunity['status'] | 'needs-review';

/** Recompute on read: a successful fetch never renews a reviewed status. */
export function opportunityStatus(p: Opportunity, now: Date): OpportunityStatus {
	const time = now.getTime();
	if (!Number.isFinite(time)) throw new Error('Invalid current time.');
	const reviewed = Date.parse(`${p.reviewedAt}T00:00:00Z`);
	if (time < reviewed) return 'needs-review';
	if (p.deadlineAt && time >= Date.parse(p.deadlineAt)) return 'closed';
	if (time >= reviewed + p.reviewWithinDays * 86_400_000) return 'needs-review';
	return p.status;
}

export const opportunityLabels: Record<OpportunityStatus, string> = {
	open: 'Open at last review',
	closed: 'Closed',
	upcoming: 'Upcoming',
	unknown: 'Status unknown',
	'needs-review': 'Needs a fresh check'
};
