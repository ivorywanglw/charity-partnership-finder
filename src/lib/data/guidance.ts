export type GuidanceItem = {
	id: string;
	topic: string;
	mustDo: string;
	canDecide: string;
	askNext: string;
	source: string;
};

/** Plain-English separation of regulatory must-dos vs board choices. Demo content only. */
export const GUIDANCE: GuidanceItem[] = [
	{
		id: 'purpose',
		topic: 'Charitable purpose & public benefit',
		mustDo:
			'The charity must only pursue its registered charitable purposes and show public benefit.',
		canDecide:
			'How you prioritise activities within those purposes, and which programmes to run this year.',
		askNext: 'Is every current project clearly linked to our registered objects?',
		source: 'Charity Commission — public benefit guidance'
	},
	{
		id: 'trustees',
		topic: 'Trustee duties',
		mustDo:
			'Trustees must act in the charity’s best interests, manage conflicts, and take reasonable care.',
		canDecide:
			'Board size (within your governing document), committee structure, and how often you meet.',
		askNext: 'Do we have a written conflicts register that everyone knows how to use?',
		source: 'Charity Commission — the essential trustee (CC3)'
	},
	{
		id: 'finance',
		topic: 'Money & accounts',
		mustDo:
			'Keep proper financial records, prepare accounts, and file them with the Commission on time.',
		canDecide:
			'Which accounting software you use, reserves policy detail, and how detailed management reports look.',
		askNext: 'Who checks that filing deadlines are in the calendar?',
		source: 'Charity Commission — charity reporting and accounting'
	},
	{
		id: 'safeguarding',
		topic: 'Safeguarding',
		mustDo:
			'Protect people who come into contact with your charity and report serious incidents when required.',
		canDecide:
			'Which training provider you use, and how detailed your local procedures are beyond the legal minimum.',
		askNext: 'When did we last review our safeguarding policy as a full board?',
		source: 'Charity Commission — safeguarding and protecting people'
	},
	{
		id: 'fundraising',
		topic: 'Fundraising',
		mustDo:
			'Fundraising must be legal, open and respectful; serious issues may need reporting.',
		canDecide:
			'Whether you use face-to-face agencies, crowdfunding, or community events — and your tone of voice.',
		askNext: 'Do our fundraising materials match what we actually spend money on?',
		source: 'Charity Commission — fundraising guidance'
	},
	{
		id: 'payments',
		topic: 'Paying trustees',
		mustDo:
			'Trustees are usually unpaid. Paying a trustee needs proper authority and is tightly controlled.',
		canDecide:
			'Whether to reimburse reasonable expenses, and how generous those expense rules are.',
		askNext: 'Is any payment to a trustee clearly authorised in our governing document?',
		source: 'Charity Commission — trustee expenses and payments (CC11)'
	},
	{
		id: 'data',
		topic: 'Personal data',
		mustDo:
			'Follow UK GDPR / Data Protection Act rules when you hold people’s information.',
		canDecide:
			'Which CRM or spreadsheet you use, and how long you keep marketing contacts (within the law).',
		askNext: 'Do we know what personal data we hold and why?',
		source: 'ICO — charities and not-for-profits'
	},
	{
		id: 'trading',
		topic: 'Trading & subsidiaries',
		mustDo:
			'Primary-purpose trading is fine; substantial non-primary trading usually needs a trading subsidiary.',
		canDecide:
			'Whether to sell merchandise, run a café, or keep everything grant-funded.',
		askNext: 'Is any income looking more like a business than a charitable activity?',
		source: 'Charity Commission — trustees trading and tax (CC35)'
	}
];
