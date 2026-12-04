/**
 * Client side of Ask: run the keyword parser, then ask the optional model route. The model's
 * filters are used only when the route says it used the model and they pass `validateFilters`
 * again here; anything else keeps the keyword result.
 */
import { parseQuery, validateFilters, type ParseResult } from './parse.js';

export type Interpretation = ParseResult & {
	source: 'keywords' | 'model';
	/** Model label when source is 'model'. */
	model?: string;
	/** Set when the model was tried but its reply could not be used. */
	fallback?: string;
};

/** Response of POST /api/place/query. */
export type QueryResponse = {
	source: 'keywords' | 'model';
	filters?: unknown;
	model?: string;
	fallback?: string;
};

export const QUERY_ENDPOINT = '/api/place/query';
const FALLBACK_NOTE = 'The model reply could not be used, so keyword matching was used instead.';

export async function interpret(
	text: string,
	opts: { fetch?: typeof fetch; timeoutMs?: number } = {}
): Promise<Interpretation> {
	const local: Interpretation = { ...parseQuery(text), source: 'keywords' };
	try {
		const res = await (opts.fetch ?? fetch)(QUERY_ENDPOINT, {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ text }),
			signal: AbortSignal.timeout(opts.timeoutMs ?? 10000)
		});
		if (!res.ok) return local;
		const body = (await res.json()) as QueryResponse;
		if (body.source !== 'model') return body.fallback ? { ...local, fallback: FALLBACK_NOTE } : local;
		const checked = validateFilters(body.filters);
		if (!checked.ok) return { ...local, fallback: FALLBACK_NOTE };
		return { filters: checked.filters, alternatives: [], notes: [], source: 'model', model: body.model };
	} catch {
		return local;
	}
}
