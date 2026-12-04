import { PEERS, haversineKm, incomeBand, tagOverlap, type PeerCharity } from '#lib/data/peers.js';

export type LiveCharity = {
	id: string;
	name: string;
	number: string;
	description: string;
	income: number | null;
	postcode: string | null;
	tags: string[];
	source: 'findthatcharity' | 'seed';
};

type FtcOrg = {
	id?: string;
	name?: string;
	charityNumber?: string | number;
	description?: string;
	latestIncome?: number | null;
	location?: { id?: string; name?: string; type?: string }[];
};

const TAG_WORDS: Record<string, string[]> = {
	children: ['child', 'children', 'young people', 'youth', 'school', 'pupil'],
	education: ['education', 'learning', 'training', 'school', 'literacy'],
	health: ['health', 'wellbeing', 'medical', 'nhs'],
	'mental-health': ['mental health', 'counselling', 'wellbeing', 'anxiety', 'depression'],
	housing: ['housing', 'homeless', 'tenancy', 'accommodation'],
	homelessness: ['homeless', 'rough sleep', 'hostel'],
	refugees: ['refugee', 'asylum', 'migrant', 'migration'],
	advice: ['advice', 'advocacy', 'information', 'guidance'],
	poverty: ['poverty', 'hardship', 'crisis', 'destitution'],
	food: ['food', 'meal', 'hunger', 'foodbank', 'food bank'],
	community: ['community', 'neighbourhood', 'local'],
	arts: ['art', 'drama', 'theatre', 'creative', 'music'],
	'older-people': ['older', 'ageing', 'elderly', 'pensioner'],
	youth: ['youth', 'teenager', 'young adult'],
	families: ['famil', 'parent', 'carer'],
	benefits: ['benefit', 'universal credit', 'welfare'],
	debt: ['debt', 'money advice'],
	digital: ['digital', 'online', 'computer', 'internet'],
	environment: ['environment', 'climate', 'green', 'surplus'],
	advocacy: ['campaign', 'advocacy', 'policy'],
	local: ['local', 'borough', 'neighbourhood']
};

function inferTags(text: string): string[] {
	const lower = text.toLowerCase();
	return Object.entries(TAG_WORDS)
		.filter(([, words]) => words.some((w) => lower.includes(w)))
		.map(([tag]) => tag);
}

function hqPostcode(org: FtcOrg): string | null {
	const hq = org.location?.find((l) => l.type === 'HQ');
	const raw = hq?.id || hq?.name;
	if (!raw) return null;
	// HQ ids are often postcodes
	if (/^[A-Z]{1,2}\d/i.test(raw)) return raw.toUpperCase();
	return null;
}

export async function lookupByNumber(number: string): Promise<LiveCharity | null> {
	const clean = number.replace(/\D/g, '');
	if (!clean) return null;
	const seed = PEERS.find((p) => p.number === clean);
	if (seed) {
		return {
			id: seed.id,
			name: seed.name,
			number: seed.number,
			description: seed.purpose,
			income: seed.income,
			postcode: seed.postcode,
			tags: seed.tags,
			source: 'seed'
		};
	}
	const res = await fetch(`https://findthatcharity.uk/orgid/GB-CHC-${clean}.json`, {
		headers: { accept: 'application/json' }
	});
	if (!res.ok) return null;
	const org = (await res.json()) as FtcOrg;
	const description = org.description || '';
	return {
		id: org.id || `GB-CHC-${clean}`,
		name: org.name || `Charity ${clean}`,
		number: String(org.charityNumber ?? clean),
		description,
		income: org.latestIncome ?? null,
		postcode: hqPostcode(org),
		tags: inferTags(`${org.name ?? ''} ${description}`),
		source: 'findthatcharity'
	};
}

export async function lookupByName(name: string): Promise<LiveCharity | null> {
	const queries = JSON.stringify({
		q1: { query: name, limit: 5, type: 'registered-charity' }
	});
	const res = await fetch('https://findthatcharity.uk/reconcile', {
		method: 'POST',
		headers: { 'content-type': 'application/x-www-form-urlencoded' },
		body: new URLSearchParams({ queries })
	});
	if (!res.ok) return null;
	const data = (await res.json()) as {
		q1?: { result?: { id: string; name: string; score: number }[] };
	};
	const hit = data.q1?.result?.[0];
	if (!hit?.id?.includes('GB-CHC-')) return null;
	const number = hit.id.replace('GB-CHC-', '');
	return lookupByNumber(number);
}

export async function geocode(postcode: string): Promise<{ lat: number; lng: number } | null> {
	const clean = postcode.replace(/\s+/g, '');
	const res = await fetch(`https://api.postcodes.io/postcodes/${encodeURIComponent(clean)}`);
	if (!res.ok) return null;
	const data = (await res.json()) as {
		status: number;
		result?: { latitude: number; longitude: number };
	};
	if (!data.result) return null;
	return { lat: data.result.latitude, lng: data.result.longitude };
}

export type PeerMatch = PeerCharity & {
	distanceKm: number | null;
	sharedTags: string[];
	score: number;
	sizeBand: string;
};

export async function findPeers(input: {
	name?: string;
	number?: string;
	postcode?: string;
	purpose?: string;
}): Promise<{ focus: LiveCharity | null; peers: PeerMatch[]; note: string }> {
	let focus: LiveCharity | null = null;
	if (input.number) focus = await lookupByNumber(input.number);
	else if (input.name) focus = await lookupByName(input.name);

	const purposeTags = inferTags(input.purpose || focus?.description || focus?.name || '');
	const tags = [...new Set([...(focus?.tags ?? []), ...purposeTags])];
	const postcode = input.postcode || focus?.postcode || '';
	const origin = postcode ? await geocode(postcode) : null;
	const focusIncome = focus?.income ?? null;

	const peers: PeerMatch[] = PEERS.filter((p) => p.number !== focus?.number)
		.map((p) => {
			const sharedTags = tags.length
				? p.tags.filter((t) => tags.includes(t))
				: [];
			const distanceKm = origin ? haversineKm(origin, p) : null;
			const tagScore = sharedTags.length * 12;
			const distanceScore =
				distanceKm == null ? 0 : Math.max(0, 40 - distanceKm); // closer = better
			const sizeScore =
				focusIncome == null
					? 5
					: Math.max(0, 20 - Math.abs(Math.log10(focusIncome + 1) - Math.log10(p.income + 1)) * 10);
			return {
				...p,
				distanceKm: distanceKm == null ? null : Math.round(distanceKm * 10) / 10,
				sharedTags,
				score: tagScore + distanceScore + sizeScore + tagOverlap(tags, p.tags),
				sizeBand: incomeBand(p.income)
			};
		})
		.filter((p) => p.score > 8 || (p.distanceKm != null && p.distanceKm < 25))
		.sort((a, b) => b.score - a.score)
		.slice(0, 8);

	const note = focus
		? `Matched against Find that Charity / seed peers for ${focus.name}. Demo distances use postcodes.io.`
		: 'No live charity matched — showing seed peers from your purpose/postcode filters. Try a registered charity number for a richer profile.';

	return { focus, peers, note };
}
