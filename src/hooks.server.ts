import type { Handle } from '@sveltejs/kit/hooks';
import { DEMO_USER } from '#lib/server/auth.js';

function redirectTo(url: URL, path: string) {
	return new Response(null, {
		status: 303,
		headers: { location: new URL(path, url).pathname + new URL(path, url).search }
	});
}

export const handle: Handle = async ({ event, resolve }) => {
	// No login gate — workspace always runs as the demo admin account.
	event.locals.user = { username: DEMO_USER };

	const path = event.url.pathname;
	if (path === '/login' || path.startsWith('/login/')) {
		return redirectTo(event.url, '/');
	}

	return resolve(event);
};
