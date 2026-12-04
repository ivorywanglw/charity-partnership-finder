export type CyberAction = {
	id: string;
	title: string;
	why: string;
	doThis: string;
	owner: string;
};

/** Short trustee-ready actions inspired by NCSC-style advice. Not a full security programme. */
export const CYBER_ACTIONS: CyberAction[] = [
	{
		id: 'passwords',
		title: 'Turn on multi-factor authentication',
		why: 'Stolen passwords are the most common way small charities get locked out of email and banking.',
		doThis: 'Enable MFA on email, banking, cloud storage and the admin account for your website.',
		owner: 'Chair or nominated trustee + whoever manages IT'
	},
	{
		id: 'backups',
		title: 'Check that backups actually restore',
		why: 'Agencies often say backups exist; boards rarely see a successful restore test.',
		doThis: 'Ask for the last restore-test date in writing. Aim for at least once a year.',
		owner: 'Treasurer / operations lead'
	},
	{
		id: 'updates',
		title: 'Keep devices and software updated',
		why: 'Unpatched laptops and old plugins are an easy way in.',
		doThis: 'Confirm automatic updates are on for charity devices and the website CMS.',
		owner: 'Whoever manages devices or your IT provider'
	},
	{
		id: 'inbox',
		title: 'Agree how volunteers check suspicious messages',
		why: 'Shared inboxes get invoice scams and fake “CEO” payment requests.',
		doThis: 'Use the Scam Spotter walkthrough below before paying or sharing passwords.',
		owner: 'All staff and volunteers who handle email or payments'
	},
	{
		id: 'provider',
		title: 'Ask your IT provider three plain questions',
		why: 'Small charities often outsource security without knowing what “good” looks like.',
		doThis:
			'Ask: Who gets MFA? When was the last backup restore? Who patches the website — and how fast?',
		owner: 'Board, once a year'
	}
];

export type ProviderQuestion = {
	id: string;
	question: string;
	good: string;
	redFlag: string;
};

export const PROVIDER_QUESTIONS: ProviderQuestion[] = [
	{
		id: 'mfa',
		question: 'Which accounts have multi-factor authentication, and who can turn it off?',
		good: 'All admin and email accounts; changes are logged; you can name who has access.',
		redFlag: '“We don’t usually bother for small clients” or no written answer.'
	},
	{
		id: 'backup',
		question: 'When did you last successfully restore a backup for us?',
		good: 'A dated restore test (even a sample folder) within the last 12 months.',
		redFlag: '“Backups run every night” with no restore evidence.'
	},
	{
		id: 'patch',
		question: 'Who applies security updates to our website and laptops, and how quickly?',
		good: 'Named owner, critical patches within days, routine updates on a schedule.',
		redFlag: '“Whenever we get round to it” or unclear ownership.'
	}
];
