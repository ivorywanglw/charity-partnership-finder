import { getAccountProfile } from '#lib/server/auth.js';
import { llmConfigured, llmModelLabel } from '#lib/server/llm.js';
import type { PageServerLoad } from './$types.js';

export const load: PageServerLoad = async ({ locals, cookies, url }) => {
	const username = locals.user?.username ?? 'admin';
	const profile = getAccountProfile(cookies, username);
	return {
		user: locals.user ?? { username: 'admin' },
		profile,
		tab: url.searchParams.get('tab') || 'workspace',
		aiReady: llmConfigured(),
		aiModel: llmModelLabel()
	};
};
