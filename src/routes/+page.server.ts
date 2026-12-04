import { INCOME_PRESETS, RADIUS_OPTIONS } from '#lib/data/peers.js';
import { findPeers, type PeerSearchInput } from '#lib/server/charity.js';
import { llmConfigured, llmModelLabel } from '#lib/server/llm.js';

const REGISTERED_AFTER_OPTIONS = [1, 3, 5, 10, 20] as const;

function num(v: string | null): number | null {
	if (v == null || v === '') return null;
	const n = Number(v);
	return Number.isFinite(n) ? n : null;
}

function parseInput(url: URL): PeerSearchInput & {
	incomePreset: string;
	hasQuery: boolean;
	excludeSchoolPta: boolean;
	registeredAfter: number | null;
	limit: number;
} {
	const q = (url.searchParams.get('q') ?? '').trim();
	const number = (url.searchParams.get('number') ?? '').trim();
	const postcode = (url.searchParams.get('postcode') ?? '').trim();
	const radiusRaw = num(url.searchParams.get('radius')) ?? 5;
	const radius = RADIUS_OPTIONS.includes(radiusRaw as (typeof RADIUS_OPTIONS)[number])
		? radiusRaw
		: 5;
	const incomePreset = url.searchParams.get('size') ?? 'any';
	const preset = INCOME_PRESETS.find((p) => p.id === incomePreset) ?? INCOME_PRESETS[0];
	const countryParam = url.searchParams.get('country') ?? 'ew';
	const country = (['ew', 'sc', 'ni'].includes(countryParam) ? countryParam : 'ew') as
		| 'ew'
		| 'sc'
		| 'ni';
	const sortParam = url.searchParams.get('sort') ?? 'match';
	const sort = (['match', 'distance', 'income'].includes(sortParam) ? sortParam : 'match') as
		| 'match'
		| 'distance'
		| 'income';
	const hasWebsite = url.searchParams.get('website') === '1';
	const hasAccounts = url.searchParams.get('accounts') === '1';
	const excludeSchoolPta = url.searchParams.get('schools') !== '1';
	const registeredRaw = num(url.searchParams.get('registered'));
	const registeredAfter =
		registeredRaw != null &&
		REGISTERED_AFTER_OPTIONS.includes(registeredRaw as (typeof REGISTERED_AFTER_OPTIONS)[number])
			? registeredRaw
			: null;
	const limitRaw = num(url.searchParams.get('limit')) ?? 20;
	const limit = Math.min(28, Math.max(10, limitRaw));

	return {
		q,
		number,
		postcode,
		radius,
		incomeMin: preset.min,
		incomeMax: preset.max,
		incomePreset: preset.id,
		country,
		hasWebsite,
		hasAccounts,
		registeredAfter,
		sort,
		excludeSchoolPta,
		limit,
		hasQuery: Boolean(q || number || postcode)
	};
}

const emptyGraph = { trustees: [], boards: [], sharedCount: 0 };

export async function load({ url, locals }) {
	const input = parseInput(url);
	const aiReady = llmConfigured();
	const aiModel = llmModelLabel();
	const user = locals.user;
	if (!input.hasQuery) {
		return {
			idle: true as const,
			filters: input,
			focus: null,
			peers: [],
			origin: null,
			mapPoints: [],
			note: 'Set a purpose and postcode in the filters, then search.',
			tagsUsed: [],
			totalCount: 0,
			searchError: null,
			elapsedMs: 0,
			aiReady,
			aiModel,
			user,
			trusteeGraph: emptyGraph
		};
	}

	try {
		const result = await findPeers(input);
		return { idle: false as const, filters: input, aiReady, aiModel, user, ...result };
	} catch (e) {
		console.error(e);
		return {
			idle: false as const,
			filters: input,
			focus: null,
			peers: [],
			origin: null,
			mapPoints: [],
			note: '',
			tagsUsed: [],
			totalCount: 0,
			searchError: (e as Error).message || 'Search failed',
			elapsedMs: 0,
			aiReady,
			aiModel,
			user,
			trusteeGraph: emptyGraph
		};
	}
}
