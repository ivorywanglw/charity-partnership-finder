export interface FundingContext {
	charityId?: string;
	name: string;
	annualIncome: number | null;
	purpose: string;
	peerIds: string[];
	demo: boolean;
}
export function fundingLink(
	focus: { id: string; name: string; income: number | null } | null,
	peers: { id: string }[],
	purpose = ''
) {
	const query = new URLSearchParams();
	if (purpose.trim()) query.set('purpose', purpose.trim().slice(0, 2000));
	if (focus) {
		query.set('charityId', focus.id);
		query.set('name', focus.name);
		if (focus.income !== null) query.set('income', String(focus.income));
	}
	for (const peer of peers.slice(0, 30)) query.append('peer', peer.id);
	return `/funders?${query}`;
}
export function fundingContext(params: URLSearchParams): FundingContext {
	if (params.get('demo') === 'youth-club')
		return {
			charityId: 'GB-CHC-302947',
			name: "Bromley and Downham Boys' Club",
			annualIncome: 59178,
			purpose: 'Weekly football and boxing sessions for young people in our local community.',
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
	const id = params.get('charityId') ?? '';
	const income =
		params.has('income') && params.get('income')!.trim() ? Number(params.get('income')) : null;
	return {
		charityId: valid(id) ? id : undefined,
		name: (params.get('name') ?? '').slice(0, 160),
		purpose: (params.get('purpose') ?? '').trim().slice(0, 2000),
		annualIncome: income !== null && Number.isFinite(income) && income >= 0 ? income : null,
		peerIds: [...new Set(params.getAll('peer').filter(valid))]
			.filter((peer) => peer !== id)
			.slice(0, 30),
		demo: false
	};
}
