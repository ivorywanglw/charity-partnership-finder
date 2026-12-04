/**
 * Place Ask: turn a question into Place filters. Uses the model only when OpenRouter is
 * configured; the reply must be JSON that passes `validateFilters`, otherwise the keyword
 * parser's result is returned. The model never computes or returns figures.
 */
import { json } from '@sveltejs/kit';
import { complete, llmConfigured, llmModelLabel } from '#lib/server/llm.js';
import { extractJson, modelPrompt, parseQuery, validateFilters } from '#lib/place/tools/ask/parse.js';
import type { QueryResponse } from '#lib/place/tools/ask/interpret.js';

const MAX_LENGTH = 300;

export async function POST({ request }) {
	let text = '';
	try {
		const body = (await request.json()) as { text?: unknown };
		text = typeof body.text === 'string' ? body.text.trim().slice(0, MAX_LENGTH) : '';
	} catch {
		return json({ error: 'Invalid JSON' }, { status: 400 });
	}
	if (!text) return json({ error: 'Type a question first' }, { status: 400 });

	const keywords = parseQuery(text).filters;
	if (!llmConfigured()) {
		return json({ source: 'keywords', filters: keywords } satisfies QueryResponse);
	}

	try {
		const reply = await complete(
			[
				{ role: 'system', content: modelPrompt() },
				{ role: 'user', content: text }
			],
			{ maxTokens: 300 }
		);
		const checked = validateFilters(extractJson(reply));
		if (!checked.ok) throw new Error(checked.error);
		return json({ source: 'model', filters: checked.filters, model: llmModelLabel() } satisfies QueryResponse);
	} catch (err) {
		console.warn('[place/query] model reply not used:', err instanceof Error ? err.message : err);
		return json({
			source: 'keywords',
			filters: keywords,
			fallback: 'The model reply could not be used, so keyword matching was used instead.'
		} satisfies QueryResponse);
	}
}
