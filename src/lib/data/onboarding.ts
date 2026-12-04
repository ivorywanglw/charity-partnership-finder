/** Light trustee onboarding checklist — first meetings onwards. Demo content only. */
export type OnboardingStep = {
	id: string;
	when: string;
	title: string;
	detail: string;
};

export const ONBOARDING: OnboardingStep[] = [
	{
		id: 'pack',
		when: 'Before meeting 1',
		title: 'Read the short pack, not the whole website dump',
		detail:
			'Governing document, latest accounts, current strategy (1–2 pages), and who to call with questions.'
	},
	{
		id: 'meet',
		when: 'Meeting 1',
		title: 'Meet the board and hear one live decision',
		detail:
			'Sit in on how the board weighs risk, money and impact — better than another PDF.'
	},
	{
		id: 'duties',
		when: 'Month 1',
		title: 'Know the six trustee duties in plain English',
		detail:
			'Use the Rules cards: what the Commission requires vs what this board chooses.'
	},
	{
		id: 'money',
		when: 'Month 1–2',
		title: 'See how money actually moves',
		detail:
			'Who can spend, where reports live, and when accounts are filed.'
	},
	{
		id: 'safeguard',
		when: 'Month 2',
		title: 'Confirm safeguarding and serious-incident basics',
		detail:
			'Where the policy is, who the lead is, and what “report to the Commission” means here.'
	},
	{
		id: 'return',
		when: 'Ongoing',
		title: 'Keep a searchable place to come back to',
		detail:
			'This toolkit’s Rules + Safety pages are meant to replace a forgotten printout pile.'
	}
];
