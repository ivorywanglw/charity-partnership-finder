/**
 * OpenRouter chat completions — server only; key never reaches the browser.
 */
import { OPENROUTER_API_KEY, OPENROUTER_MODEL } from '$app/env/private';

export type Message = {
	role: 'system' | 'user' | 'assistant';
	content: string;
};

export function llmConfigured() {
	return Boolean(OPENROUTER_API_KEY);
}

/** Safe to show in UI — never expose the API key. */
export function llmModelLabel() {
	return OPENROUTER_MODEL || 'openrouter/auto';
}

export async function complete(messages: Message[], opts?: { maxTokens?: number }): Promise<string> {
	if (!OPENROUTER_API_KEY) {
		throw new Error('OPENROUTER_API_KEY is not set — add it in the hack day Environment panel.');
	}
	const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
		method: 'POST',
		headers: {
			authorization: `Bearer ${OPENROUTER_API_KEY}`,
			'content-type': 'application/json',
			'x-title': 'Charity Peer Finder'
		},
		body: JSON.stringify({
			model: OPENROUTER_MODEL,
			messages,
			max_tokens: opts?.maxTokens ?? 700,
			temperature: 0.4
		})
	});
	if (!res.ok) {
		throw new Error(`OpenRouter ${res.status}: ${(await res.text()).slice(0, 280)}`);
	}
	const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
	return data.choices?.[0]?.message?.content?.trim() ?? '';
}
