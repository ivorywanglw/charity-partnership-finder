/**
 * Collaborate × Funding: the "Funding together" hand-off from a suggestion card to /funders.
 *
 * The lead-applicant choice (focus or partner) is stored locally, per pair, for this tab.
 * Later: the funder module's FundingContext will gain `partnerIds` with a lead flag, and
 * `fundingLink` will carry them so /funders can rebuild the combined profile. Until then the
 * lead travels as the applicant and the other charity as a `peer` in the existing hand-off.
 * No personal data goes in the URL.
 */
import { fundingLink } from '#lib/funding/handoff.ts';

export type LeadApplicant = 'focus' | 'partner';

class LeadApplicants {
	#byPair = $state<Record<string, LeadApplicant>>({});

	get(focusId: string, partnerId: string): LeadApplicant {
		return this.#byPair[`${focusId}|${partnerId}`] ?? 'focus';
	}

	set(focusId: string, partnerId: string, lead: LeadApplicant) {
		this.#byPair = { ...this.#byPair, [`${focusId}|${partnerId}`]: lead };
	}
}

export const leadApplicants = new LeadApplicants();

type Org = { id: string; name: string };

export function fundingTogetherHref(
	focus: Org,
	partner: Org,
	lead: LeadApplicant,
	opts: { purpose: string; area: string; returnTo: string }
): string {
	const [applicant, other] = lead === 'focus' ? [focus, partner] : [partner, focus];
	return fundingLink(
		{ id: applicant.id, name: applicant.name, income: null },
		[{ id: other.id }],
		opts.purpose,
		{ area: opts.area, returnTo: opts.returnTo }
	);
}
