export type ToolOption = {
	id: string;
	name: string;
	category: string;
	overlapWith: string[];
	discountHint: string;
	goodFor: string;
	watchOut: string;
};

/** Common charity tooling checklist with overlap + Charity Digital style discount prompts. */
export const TOOLS: ToolOption[] = [
	{
		id: 'google-workspace',
		name: 'Google Workspace',
		category: 'Email & docs',
		overlapWith: ['microsoft-365'],
		discountHint: 'Nonprofits often get Google Workspace for Nonprofits discounts via Charity Digital / Google.',
		goodFor: 'Shared drives, Meet, forms',
		watchOut: 'Paying full price when a nonprofit plan exists'
	},
	{
		id: 'microsoft-365',
		name: 'Microsoft 365',
		category: 'Email & docs',
		overlapWith: ['google-workspace'],
		discountHint: 'Microsoft philanthropy / Charity Digital often list nonprofit licences.',
		goodFor: 'Outlook shops, Teams, SharePoint',
		watchOut: 'Running both M365 and Google for the same team'
	},
	{
		id: 'mailchimp',
		name: 'Mailchimp',
		category: 'Email marketing',
		overlapWith: ['brevo', 'outlook-lists'],
		discountHint: 'Check Charity Digital for nonprofit email platform offers.',
		goodFor: 'Newsletters and simple journeys',
		watchOut: 'Paying for contacts who never engaged'
	},
	{
		id: 'brevo',
		name: 'Brevo (Sendinblue)',
		category: 'Email marketing',
		overlapWith: ['mailchimp'],
		discountHint: 'Compare free tiers before upgrading.',
		goodFor: 'Lower-cost email + SMS',
		watchOut: 'Duplicate lists across two ESPs'
	},
	{
		id: 'outlook-lists',
		name: 'Outlook / Gmail contact lists only',
		category: 'Email marketing',
		overlapWith: ['mailchimp', 'brevo'],
		discountHint: 'Fine at tiny scale; plan a proper tool before you hit ~200 engaged contacts.',
		goodFor: 'Very small mailing lists',
		watchOut: 'No consent trail or unsubscribe handling'
	},
	{
		id: 'beacon',
		name: 'Beacon CRM',
		category: 'CRM',
		overlapWith: ['salesforce', 'donorfy', 'spreadsheet-crm'],
		discountHint: 'Ask about charity pricing; avoid running a second CRM “just in case”.',
		goodFor: 'UK charity fundraising CRM',
		watchOut: 'Email tracking gaps if you also keep a parallel spreadsheet'
	},
	{
		id: 'donorfy',
		name: 'Donorfy',
		category: 'CRM',
		overlapWith: ['beacon', 'salesforce', 'spreadsheet-crm'],
		discountHint: 'Compare against your actual supporter volume.',
		goodFor: 'Donor management for growing charities',
		watchOut: 'Paying for seats nobody logs into'
	},
	{
		id: 'salesforce',
		name: 'Salesforce Nonprofit Cloud',
		category: 'CRM',
		overlapWith: ['beacon', 'donorfy', 'spreadsheet-crm'],
		discountHint: 'Nonprofit licences exist — still budget for setup time.',
		goodFor: 'Complex programmes and reporting',
		watchOut: 'Overkill for micro charities'
	},
	{
		id: 'spreadsheet-crm',
		name: 'Spreadsheet as CRM',
		category: 'CRM',
		overlapWith: ['beacon', 'donorfy', 'salesforce'],
		discountHint: 'Free, until duplicates and missing consent become costly.',
		goodFor: 'Under ~200 contacts with one owner',
		watchOut: 'No audit trail; easy to email people without consent'
	},
	{
		id: 'zoom',
		name: 'Zoom',
		category: 'Meetings',
		overlapWith: ['teams-meet', 'meet'],
		discountHint: 'Charity Digital often lists Zoom for Nonprofits.',
		goodFor: 'External webinars and large calls',
		watchOut: 'Paying for Zoom when you already have Meet/Teams'
	},
	{
		id: 'teams-meet',
		name: 'Microsoft Teams meetings',
		category: 'Meetings',
		overlapWith: ['zoom', 'meet'],
		discountHint: 'Included with many M365 nonprofit plans.',
		goodFor: 'Internal meetings if you are on M365',
		watchOut: 'Three meeting tools for one team'
	},
	{
		id: 'meet',
		name: 'Google Meet',
		category: 'Meetings',
		overlapWith: ['zoom', 'teams-meet'],
		discountHint: 'Included with many Google nonprofit plans.',
		goodFor: 'Internal meetings if you are on Google',
		watchOut: 'Three meeting tools for one team'
	},
	{
		id: 'canva',
		name: 'Canva',
		category: 'Design',
		overlapWith: ['adobe'],
		discountHint: 'Canva for Nonprofits is commonly listed via Charity Digital.',
		goodFor: 'Social posts and simple flyers',
		watchOut: 'Many unpaid Pro seats'
	},
	{
		id: 'adobe',
		name: 'Adobe Creative Cloud',
		category: 'Design',
		overlapWith: ['canva'],
		discountHint: 'Check nonprofit pricing before buying full CC for every volunteer.',
		goodFor: 'Pro design and print',
		watchOut: 'Paying Adobe + Canva Pro for the same people'
	},
	{
		id: 'xero',
		name: 'Xero',
		category: 'Finance',
		overlapWith: ['quickbooks', 'sage'],
		discountHint: 'Ask your accountant about charity rates.',
		goodFor: 'Cloud bookkeeping',
		watchOut: 'Running two ledgers “temporarily”'
	},
	{
		id: 'quickbooks',
		name: 'QuickBooks',
		category: 'Finance',
		overlapWith: ['xero', 'sage'],
		discountHint: 'Compare with Xero for your accountant’s preference.',
		goodFor: 'Cloud bookkeeping',
		watchOut: 'Unused user seats'
	},
	{
		id: 'sage',
		name: 'Sage',
		category: 'Finance',
		overlapWith: ['xero', 'quickbooks'],
		discountHint: 'Legacy installs can hide unused modules — review yearly.',
		goodFor: 'Established finance teams',
		watchOut: 'Paying for modules nobody opens'
	},
	{
		id: 'dropbox',
		name: 'Dropbox',
		category: 'File storage',
		overlapWith: ['onedrive', 'gdrive'],
		discountHint: 'Often redundant if you already pay for M365 or Google.',
		goodFor: 'External file sharing',
		watchOut: 'Files scattered across three drives'
	},
	{
		id: 'onedrive',
		name: 'OneDrive / SharePoint',
		category: 'File storage',
		overlapWith: ['dropbox', 'gdrive'],
		discountHint: 'Usually included with M365 nonprofit.',
		goodFor: 'Microsoft-centred teams',
		watchOut: 'Shadow folders still living in Dropbox'
	},
	{
		id: 'gdrive',
		name: 'Google Drive',
		category: 'File storage',
		overlapWith: ['dropbox', 'onedrive'],
		discountHint: 'Usually included with Google nonprofit.',
		goodFor: 'Google-centred teams',
		watchOut: 'Shadow folders still living in Dropbox'
	}
];
