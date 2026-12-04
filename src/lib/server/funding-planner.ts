import raw from '#lib/data/opportunities.json';
import { validateOpportunities } from '#lib/funding/opportunities.ts';
import { fundingContext } from '#lib/funding/handoff.ts';
import type { PlannerData } from '#lib/funding/planner.ts';
import { recommendFunders } from '#lib/server/funders.ts';

const programmes = validateOpportunities(raw);
export async function loadFundingPlanner(
	db: D1Database,
	params: URLSearchParams,
	liveSearchAvailable: boolean
): Promise<PlannerData> {
	const context = fundingContext(params);
	const now = new Date();
	let history = null;
	let historyUnavailable = false;
	if (context.peerIds.length) {
		try {
			const result = await recommendFunders(db, context, programmes, now, 300);
			historyUnavailable = !result;
			if (result)
				history = {
					observedThrough: result.observedThrough,
					matchedPeerIds: result.matchedPeerIds,
					funders: result.funders.map((f) => ({
						funderId: f.funderId,
						peerCount: f.peerCount,
						evidence: f.evidence.map((g) => ({
							recipient_name: g.recipient_name,
							amount: g.amount,
							award_date: g.award_date,
							source_url: g.source_url
						}))
					}))
				};
		} catch (error) {
			console.error('Funding history unavailable', error);
			historyUnavailable = true;
		}
	}
	const start = new Date(now);
	start.setUTCDate(start.getUTCDate() + 120);
	return {
		liveSearchAvailable,
		context,
		programmes,
		history,
		historyUnavailable,
		now: now.toISOString(),
		suggestedStart: start.toISOString().slice(0, 10)
	};
}
