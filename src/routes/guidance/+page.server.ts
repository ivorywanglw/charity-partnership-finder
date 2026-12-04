import { fail } from '@sveltejs/kit';
import { GUIDANCE } from '#lib/data/guidance.js';
import { ONBOARDING } from '#lib/data/onboarding.js';
import { complete } from '#lib/server/llm.js';

const SYSTEM = `You help UK charity trustees. Using only the guidance cards provided,
explain in plain English what is mandatory vs what the board can decide.
Do not invent law. If unsure, say the board should check Charity Commission guidance.
Keep it under 180 words. No personal data.`;

export function load() {
	return { items: GUIDANCE, onboarding: ONBOARDING };
}

export const actions = {
	explain: async ({ request }) => {
		const data = await request.formData();
		const topic = String(data.get('topic') ?? '').trim();
		const question = String(data.get('question') ?? '').trim();
		const item = GUIDANCE.find((g) => g.id === topic) ?? GUIDANCE[0];
		const cards = GUIDANCE.map(
			(g) =>
				`Topic: ${g.topic}\nMust do: ${g.mustDo}\nBoard can decide: ${g.canDecide}\nAsk next: ${g.askNext}\nSource: ${g.source}`
		).join('\n\n');

		try {
			const answer = await complete([
				{ role: 'system', content: SYSTEM },
				{
					role: 'user',
					content: `Guidance cards:\n${cards}\n\nFocus topic: ${item.topic}\nTrustee question: ${question || 'Summarise the must-do vs can-decide split for this topic.'}`
				}
			]);
			return { topic: item.id, question, answer };
		} catch (e) {
			console.error(e);
			return fail(502, {
				topic: item.id,
				question,
				error: (e as Error).message
			});
		}
	}
};
