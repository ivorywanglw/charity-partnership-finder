/**
 * Shared Place state (Svelte 5 runes). The shell writes `context` and `selectedArea` and syncs
 * `params` with the URL; modes and sections read them and publish map layers with `setLayers`.
 */
import type { PlaceContext, PlaceLayer, SelectedArea } from './types.js';

class PlaceState {
	/** Place panel and layers are shown only when enabled (off by default: today's workspace). */
	enabled = $state(false);
	mode = $state('around');
	context = $state<PlaceContext>({ focus: null, peers: [], origin: null, purpose: '', radiusKm: null });
	selectedArea = $state<SelectedArea | null>(null);
	/** Small string parameters mirrored in the URL as `p.<key>=<value>` (e.g. indicator id). */
	params = $state<Record<string, string>>({});
	/** Layer ids the user switched off in the layer list. */
	hidden = $state<string[]>([]);
	#byOwner = $state<Record<string, PlaceLayer[]>>({});

	/** All published layers, ordered for drawing (lowest `order` first). */
	get layers(): PlaceLayer[] {
		return Object.values(this.#byOwner)
			.flat()
			.sort((a, b) => (a.order ?? 30) - (b.order ?? 30));
	}

	/** Visible layers only. Pass these to PeerMap. */
	get visibleLayers(): PlaceLayer[] {
		return this.layers.filter((l) => !this.hidden.includes(l.id));
	}

	/** Replace every layer an owner (a mode, section or tool id) publishes. */
	setLayers(owner: string, layers: PlaceLayer[]) {
		this.#byOwner = { ...this.#byOwner, [owner]: layers };
	}

	clearLayers(owner: string) {
		const next = { ...this.#byOwner };
		delete next[owner];
		this.#byOwner = next;
	}

	setParam(key: string, value: string | null) {
		const next = { ...this.params };
		if (value === null || value === '') delete next[key];
		else next[key] = value;
		this.params = next;
	}

	toggleLayer(id: string) {
		this.hidden = this.hidden.includes(id) ? this.hidden.filter((h) => h !== id) : [...this.hidden, id];
	}
}

export const place = new PlaceState();
