import type { FundingContext } from './handoff.ts';
import type { Opportunity } from './opportunities.ts';
import type { PeerEvidence } from './matching.ts';

export interface PlannerData {
	liveSearchAvailable: boolean;
	context: FundingContext;
	programmes: Opportunity[];
	now: string;
	suggestedStart: string;
	historyUnavailable: boolean;
	history: { observedThrough: string; matchedPeerIds: string[]; funders: PeerEvidence[] } | null;
}

/** A peer selection updates evidence without discarding the project's form or search results. */
export function plannerProjectKey(context: FundingContext) {
	return JSON.stringify([
		context.charityId,
		context.purpose,
		context.area,
		context.country,
		context.annualIncome,
		context.demo
	]);
}
