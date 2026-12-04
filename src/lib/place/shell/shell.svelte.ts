/**
 * Wires the shared `place` state to the workspace page. Call `mountPlaceShell` once from the
 * page's <script> (it creates effects, so it must run during component initialisation):
 *  - reads place=1 / pmode / p.* from the URL on load and on every navigation;
 *  - writes state changes back to the URL (replace, no scroll or focus reset, no reload of data);
 *  - publishes `place.context` from the page data;
 *  - publishes the London borough boundary layer (owner 'shell') while Place is on.
 */
import { untrack } from 'svelte';
import { goto } from '$app/navigation';
import { page } from '$app/state';
import { place } from '../state.svelte.js';
import type { PlaceContext } from '../types.js';
import { boroughBoundaryLayer, SHELL_OWNER } from './boundary.js';
import { parsePlaceUrl, placeKey, writePlaceUrl, type PlaceUrlState } from './url.js';

const SHELL_LAYERS = (() => {
	const borough = boroughBoundaryLayer();
	return borough ? [borough] : [];
})();

function currentState(): PlaceUrlState {
	return { enabled: place.enabled, mode: place.mode, params: place.params };
}

function applyState(s: PlaceUrlState) {
	place.enabled = s.enabled;
	place.mode = s.mode;
	place.params = s.params;
}

export function mountPlaceShell(getContext: () => PlaceContext) {
	// Read the URL before the first render, so a shared ?place=1 link renders with Place on.
	untrack(() => applyState(parsePlaceUrl(page.url.search)));

	/** Place key of the URL we last asked `goto` for, so its echo is not re-applied. */
	let pending: string | null = null;

	// URL -> state: back/forward, a submitted search, a pasted link.
	$effect.pre(() => {
		const fromUrl = parsePlaceUrl(page.url.search);
		const key = placeKey(fromUrl);
		untrack(() => {
			if (pending !== null) {
				const echo = key === pending;
				pending = null;
				if (echo) return;
			}
			if (key !== placeKey(currentState())) applyState(fromUrl);
		});
	});

	// State -> URL: toggles, mode tabs and mode parameters.
	$effect(() => {
		const state = currentState();
		const key = placeKey(state);
		const url = page.url;
		if (key === placeKey(parsePlaceUrl(url.search))) return;
		pending = key;
		const qs = writePlaceUrl(url.search, state).toString();
		void goto(`${url.pathname}${qs ? `?${qs}` : ''}`, { replace: true, reset: false }).catch(() => {
			pending = null;
		});
	});

	// Page data -> place.context (only when it actually changes).
	let lastContext = '';
	$effect(() => {
		const ctx = getContext();
		const key = JSON.stringify(ctx);
		if (key === lastContext) return;
		lastContext = key;
		untrack(() => {
			place.context = ctx;
		});
	});

	// Borough boundaries while Place is on.
	$effect(() => {
		const on = place.enabled;
		untrack(() => {
			if (on && SHELL_LAYERS.length) place.setLayers(SHELL_OWNER, SHELL_LAYERS);
			else place.clearLayers(SHELL_OWNER);
		});
	});
}
