// "Funding together": checks reviewed programmes for a pair of charities applying jointly.
// Step 1 is an eligibility gate (pass / fail / unknown; any fail excludes). Step 2 is a
// heuristic alignment score (0 / 0.5 / 1 per criterion, weighted 50/30/20). Never combined
// with the partnership score. See docs/specs/collaboration-suggestions.md.

import { opportunityStatus, type Opportunity } from '../funding/opportunities.ts';
import { purposeOverlap } from '../funding/purpose.ts';
import type { PeerEvidence } from '../funding/matching.ts';
import { detectBeneficiaries, detectServices, type Level } from './match.ts';

export interface PairMember {
	name: string;
	purpose: string;
	income: number | null;
}
export type Gate = 'pass' | 'fail' | 'unknown';
export interface GateCheck {
	key: string;
	label: string;
	status: Gate;
	detail: string;
}
export interface AlignmentPart {
	label: string;
	weight: number;
	value: Level;
	detail: string;
}

const money = (n: number) =>
	new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP', maximumFractionDigits: 0 }).format(n);

function programmeText(p: Opportunity) {
	return [p.title, p.eligibility, ...(p.conditions?.focus ?? [])].join(' ');
}

const PARTNERSHIP_WORDS = /\b(partnership|partners?|consortium|consortia|collaborat\w*|joint)\b/i;

export function eligibility(p: Opportunity, lead: PairMember, now: Date): GateCheck[] {
	const checks: GateCheck[] = [];
	const status = opportunityStatus(p, now);
	checks.push({
		key: 'open',
		label: 'Open now',
		status: status === 'open' ? 'pass' : status === 'closed' || status === 'upcoming' ? 'fail' : 'unknown',
		detail:
			status === 'open'
				? `Open at the last review (${p.reviewedAt}).`
				: status === 'closed'
					? 'Closed at the latest check.'
					: status === 'upcoming'
						? 'Not open yet.'
						: 'Review is out of date: check the application window.'
	});
	const countries = p.conditions?.countries;
	checks.push({
		key: 'area',
		label: 'Area (London)',
		status: countries ? (countries.includes('England') ? 'pass' : 'fail') : 'unknown',
		detail: countries ? `Funds in ${countries.join(', ')}.` : 'Area not recorded for this programme.'
	});
	const { incomeMin: min, incomeMax: max, incomeMaxExclusive: excl } = p.conditions ?? {};
	if ((min === undefined && max === undefined) || lead.income == null) {
		checks.push({
			key: 'lead',
			label: 'Lead applicant',
			status: 'unknown',
			detail:
				lead.income == null
					? `${lead.name}'s income is not known.`
					: 'No income limit recorded: confirm the organisation type with the funder.'
		});
	} else {
		const low = min !== undefined && lead.income < min;
		const high = max !== undefined && (excl ? lead.income >= max : lead.income > max);
		checks.push({
			key: 'lead',
			label: 'Lead applicant',
			status: low || high ? 'fail' : 'pass',
			detail: low
				? `${lead.name}'s income is under the ${money(min!)} minimum.`
				: high
					? `${lead.name}'s income is over the ${money(max!)} limit.`
					: `${lead.name}'s income (${money(lead.income)}) is within the limits.`
		});
	}
	const mentions = PARTNERSHIP_WORDS.test(`${p.title} ${p.eligibility}`);
	checks.push({
		key: 'partnership',
		label: 'Joint applications',
		status: mentions ? 'pass' : 'unknown',
		detail: mentions
			? 'The programme text mentions partnership or joint work.'
			: 'Not stated: ask the funder whether joint bids are accepted.'
	});
	return checks;
}

export function alignment(p: Opportunity, a: PairMember, b: PairMember) {
	const combined = `${a.purpose} ${b.purpose}`;
	const text = programmeText(p);
	const overlap = purposeOverlap(combined, p);
	const objectives: Level = overlap.score >= 3 ? 1 : overlap.score >= 1 ? 0.5 : 0;
	const ben = detectBeneficiaries(combined).filter((x) => detectBeneficiaries(text).includes(x));
	const beneficiaries: Level = ben.length >= 2 ? 1 : ben.length === 1 ? 0.5 : 0;
	const svc = detectServices(combined).filter((x) => detectServices(text).includes(x));
	const activities: Level = svc.length >= 2 ? 1 : svc.length === 1 ? 0.5 : 0;
	const parts: AlignmentPart[] = [
		{
			label: 'Objectives',
			weight: 0.5,
			value: objectives,
			detail: overlap.terms.length ? `Shared terms: ${overlap.terms.slice(0, 6).join(', ')}` : 'No shared terms'
		},
		{
			label: 'Beneficiaries',
			weight: 0.3,
			value: beneficiaries,
			detail: ben.length ? ben.join(', ') : 'No shared beneficiary group'
		},
		{
			label: 'Activities',
			weight: 0.2,
			value: activities,
			detail: svc.length ? `${svc.length} matching activit${svc.length === 1 ? 'y' : 'ies'}` : 'No matching activity'
		}
	];
	const total = Math.round(parts.reduce((s, x) => s + x.weight * x.value, 0) * 1000) / 10;
	return { parts, total };
}

/** Funders in the grant history who have funded either member (name match: inferred). */
export function warmRoutes(history: PeerEvidence[], members: PairMember[]) {
	const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
	const names = members.map((m) => ({ name: m.name, key: norm(m.name) }));
	const out: { funderId: string; funded: string[] }[] = [];
	for (const f of history) {
		const funded = names
			.filter((n) => f.evidence.some((e) => norm(e.recipient_name) === n.key))
			.map((n) => n.name);
		if (funded.length) out.push({ funderId: f.funderId, funded });
	}
	return out;
}

export function fundingTogether(
	programmes: Opportunity[],
	lead: PairMember,
	partner: PairMember,
	now: Date
) {
	const rows = programmes.map((p) => {
		const gate = eligibility(p, lead, now);
		return {
			programme: p,
			gate,
			excluded: gate.some((g) => g.status === 'fail'),
			toVerify: gate.filter((g) => g.status === 'unknown').length,
			align: alignment(p, lead, partner)
		};
	});
	const eligible = rows
		.filter((r) => !r.excluded)
		.sort((x, y) => y.align.total - x.align.total || x.toVerify - y.toVerify);
	return { eligible, excluded: rows.filter((r) => r.excluded) };
}
