import { redirect } from '@sveltejs/kit';

/** Old module URL — Peer Finder now lives at `/`. */
export function load() {
	redirect(302, '/');
}
