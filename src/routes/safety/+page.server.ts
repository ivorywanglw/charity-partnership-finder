import { fail } from '@sveltejs/kit';
import { CYBER_ACTIONS, PROVIDER_QUESTIONS } from '#lib/data/cyber.js';
import { complete } from '#lib/server/llm.js';

const SYSTEM = `You help charity volunteers spot email and payment scams in the UK.
Walk through checks in plain English. Never ask for passwords or full card numbers.
If the message looks risky, say so clearly. If it might be genuine, say what to verify offline.
Keep under 200 words. Structure as short numbered steps.`;

export function load() {
	return { actions: CYBER_ACTIONS, questions: PROVIDER_QUESTIONS };
}

export const actions = {
	scam: async ({ request }) => {
		const data = await request.formData();
		const message = String(data.get('message') ?? '').trim();
		if (!message) return fail(400, { message, error: 'Paste the suspicious message first.' });
		if (message.length > 6000)
			return fail(400, { message, error: 'That message is too long for this demo.' });

		// Soft guard: discourage real personal data in demos
		if (/\b\d{16}\b/.test(message.replace(/\s/g, ''))) {
			return fail(400, {
				message: '',
				error: 'Remove card numbers before checking. Use a redacted copy.'
			});
		}

		try {
			const answer = await complete([
				{ role: 'system', content: SYSTEM },
				{
					role: 'user',
					content: `Volunteer checklist they should always do: 1) Unexpected payment or gift-card ask? 2) Sender address odd? 3) Urgency / secrecy pressure? 4) Links or attachments unexpected? 5) Can you verify by a known phone number?\n\nMessage to assess:\n${message}`
				}
			]);
			return { message, answer };
		} catch (e) {
			console.error(e);
			return fail(502, { message, error: (e as Error).message });
		}
	}
};
