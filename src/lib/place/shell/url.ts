/**
 * Place state <-> URL query string. Pure functions only (no SvelteKit imports), so they can be
 * unit tested; `shell.svelte.ts` wires them to `page.url` and `goto`.
 *
 *   place=1          Place panel and layers on (absent: today's workspace)
 *   pmode=<id>       active Place mode (omitted for the default mode)
 *   p.<key>=<value>  small mode parameters, e.g. p.indicator=age65
 */

export const PLACE_KEY = 'place';
export const MODE_KEY = 'pmode';
export const PARAM_PREFIX = 'p.';
/** Matches the initial `place.mode` in state.svelte.ts. */
export const DEFAULT_MODE = 'around';

export type PlaceUrlState = {
	enabled: boolean;
	mode: string;
	params: Record<string, string>;
};

function isPlaceKey(key: string) {
	return key === PLACE_KEY || key === MODE_KEY || (key.startsWith(PARAM_PREFIX) && key.length > PARAM_PREFIX.length);
}

/** Read Place state from a query string. Unknown or empty values fall back to defaults. */
export function parsePlaceUrl(search: URLSearchParams | string): PlaceUrlState {
	const sp = typeof search === 'string' ? new URLSearchParams(search) : search;
	const flag = sp.get(PLACE_KEY);
	const enabled = flag === '1' || flag === 'true';
	const mode = sp.get(MODE_KEY)?.trim() || DEFAULT_MODE;
	const params: Record<string, string> = {};
	for (const [key, value] of sp) {
		if (!key.startsWith(PARAM_PREFIX) || key.length <= PARAM_PREFIX.length) continue;
		if (value === '') continue;
		params[key.slice(PARAM_PREFIX.length)] = value;
	}
	return { enabled, mode, params };
}

/** The Place keys for a state, in a stable order. Empty when Place is off. */
export function placeEntries(state: PlaceUrlState): [string, string][] {
	if (!state.enabled) return [];
	const out: [string, string][] = [[PLACE_KEY, '1']];
	if (state.mode && state.mode !== DEFAULT_MODE) out.push([MODE_KEY, state.mode]);
	for (const key of Object.keys(state.params).sort()) {
		const value = state.params[key];
		if (key && value != null && value !== '') out.push([PARAM_PREFIX + key, value]);
	}
	return out;
}

/** Stable string for comparing two Place states (ignores every non-Place parameter). */
export function placeKey(state: PlaceUrlState): string {
	return new URLSearchParams(placeEntries(state)).toString();
}

/**
 * Copy `search`, replacing only the Place keys with `state`. Every other parameter (q, postcode,
 * radius, ...) keeps its value and order. Turning Place off removes all Place keys.
 */
export function writePlaceUrl(search: URLSearchParams | string, state: PlaceUrlState): URLSearchParams {
	const sp = new URLSearchParams(search);
	for (const key of [...new Set(sp.keys())]) {
		if (isPlaceKey(key)) sp.delete(key);
	}
	for (const [key, value] of placeEntries(state)) sp.append(key, value);
	return sp;
}
