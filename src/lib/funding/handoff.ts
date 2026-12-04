import { countries, type Country } from './programme-conditions.ts';
import { grantOrganisationId } from './identifiers.ts';

export interface FundingContext {
	charityId?: string;
	name: string;
	annualIncome: number | null;
	purpose: string;
	area: string;
	country?: Country;
	backHref: string;
	peerIds: string[];
	demo: boolean;
}
export function fundingLink(
	focus: { id: string; name: string; income: number | null } | null,
	peers: { id: string }[],
	purpose = '',
	location: { area?: string | null; country?: string | null; returnTo?: string } = {}
) {
	const query = new URLSearchParams();
	if (purpose.trim()) query.set('purpose', purpose.trim().slice(0, 2000));
	if (location.area?.trim()) query.set('area', location.area.trim().slice(0, 120));
	const country = projectCountry(location.country);
	if (country) query.set('country', country);
	if (location.returnTo) query.set('returnTo', workspaceLink(location.returnTo));
	if (focus) {
		query.set('charityId', grantOrganisationId(focus.id));
		query.set('name', focus.name);
		if (focus.income !== null) query.set('income', String(focus.income));
	}
	for (const peer of peers.slice(0, 30)) query.append('peer', grantOrganisationId(peer.id));
	return `/funders?${query}`;
}
export function fundingContext(params: URLSearchParams): FundingContext {
	if (params.get('demo') === 'youth-club')
		return {
			charityId: 'GB-CHC-302947',
			name: "Bromley and Downham Boys' Club",
			annualIncome: 59178,
			purpose: 'Weekly football and boxing sessions for young people in our local community.',
			area: 'London',
			country: 'England',
			backHref: '/',
			peerIds: [
				'GB-CHC-1202180',
				'GB-CHC-303145',
				'GB-CHC-1123902',
				'GB-CHC-1190960',
				'GB-CHC-1164277'
			],
			demo: true
		};
	const valid = (s: string) => /^[A-Za-z0-9][A-Za-z0-9:_.\/-]{0,159}$/.test(s);
	const id = grantOrganisationId(params.get('charityId') ?? '');
	const income =
		params.has('income') && params.get('income')!.trim() ? Number(params.get('income')) : null;
	return {
		charityId: valid(id) ? id : undefined,
		name: (params.get('name') ?? '').slice(0, 160),
		purpose: (params.get('purpose') ?? '').trim().slice(0, 2000),
		area: (params.get('area') ?? '').trim().slice(0, 120),
		country: projectCountry(params.get('country')),
		backHref: workspaceLink(params.get('returnTo')),
		annualIncome: income !== null && Number.isFinite(income) && income >= 0 ? income : null,
		peerIds: [...new Set(params.getAll('peer').filter(valid).map(grantOrganisationId))]
			.filter((peer) => peer !== id)
			.slice(0, 30),
		demo: false
	};
}

export function projectCountry(value?: string | null): Country | undefined {
	if (value === 'sc') return 'Scotland';
	if (value === 'ni') return 'Northern Ireland';
	// The combined England/Wales register does not establish a project's country.
	return countries.includes(value as Country) ? (value as Country) : undefined;
}

function workspaceLink(value?: string | null) {
	if (!value || value.length > 6000 || /[\\\u0000-\u001f]/.test(value)) return '/';
	return value === '/' || value.startsWith('/?') ? value : '/';
}
