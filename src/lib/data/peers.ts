/**
 * Public register-style demo set for peer matching.
 * Values drawn from Find that Charity / Charity Commission open data where noted.
 * Never use real personal data here.
 */
export type PeerCharity = {
	id: string;
	name: string;
	number: string;
	purpose: string;
	tags: string[];
	income: number;
	postcode: string;
	lat: number;
	lng: number;
	area: string;
};

export const PEERS: PeerCharity[] = [
	{
		id: 'GB-CHC-1078206',
		name: 'Speech Bubbles',
		number: '1078206',
		purpose: 'Drama and communication support for primary-age children',
		tags: ['children', 'education', 'arts', 'communication'],
		income: 420000,
		postcode: 'SE1 7TP',
		lat: 51.4985,
		lng: -0.1164,
		area: 'London'
	},
	{
		id: 'GB-CHC-1162200',
		name: 'Refugee Action',
		number: '1162200',
		purpose: 'Advice and advocacy for refugees and people seeking asylum',
		tags: ['refugees', 'advice', 'advocacy', 'migration'],
		income: 8500000,
		postcode: 'M1 3HZ',
		lat: 53.4778,
		lng: -2.2339,
		area: 'Manchester'
	},
	{
		id: 'GB-CHC-210759',
		name: 'Shelter, National Campaign for Homeless People',
		number: '210759',
		purpose: 'Housing advice and campaigning on homelessness',
		tags: ['housing', 'homelessness', 'advice', 'advocacy'],
		income: 70000000,
		postcode: 'EC1V 9HU',
		lat: 51.5274,
		lng: -0.0885,
		area: 'London'
	},
	{
		id: 'GB-CHC-1092772',
		name: 'Mind',
		number: '1092772',
		purpose: 'Mental health support, information and campaigning',
		tags: ['health', 'mental-health', 'advice', 'advocacy'],
		income: 45000000,
		postcode: 'E15 4BQ',
		lat: 51.5423,
		lng: 0.0022,
		area: 'London'
	},
	{
		id: 'GB-CHC-226227',
		name: 'Age UK',
		number: '226227',
		purpose: 'Support, advice and services for older people',
		tags: ['older-people', 'advice', 'health', 'community'],
		income: 120000000,
		postcode: 'WC1H 9NA',
		lat: 51.5262,
		lng: -0.1282,
		area: 'London'
	},
	{
		id: 'GB-CHC-1107791',
		name: 'Citizens Advice',
		number: '1107791',
		purpose: 'Independent advice on rights, benefits and consumer issues',
		tags: ['advice', 'benefits', 'community', 'debt'],
		income: 150000000,
		postcode: 'EC1M 5RN',
		lat: 51.5236,
		lng: -0.0994,
		area: 'London'
	},
	{
		id: 'GB-CHC-326159',
		name: 'The Trussell Trust',
		number: '326159',
		purpose: 'Food banks and campaigning on poverty',
		tags: ['poverty', 'food', 'community', 'advocacy'],
		income: 80000000,
		postcode: 'SP1 2TJ',
		lat: 51.0647,
		lng: -1.7943,
		area: 'Salisbury'
	},
	{
		id: 'GB-CHC-802052',
		name: 'Crisis',
		number: '802052',
		purpose: 'Ending homelessness through services and research',
		tags: ['homelessness', 'housing', 'advocacy', 'research'],
		income: 50000000,
		postcode: 'E1 6LT',
		lat: 51.5205,
		lng: -0.0742,
		area: 'London'
	},
	{
		id: 'GB-CHC-1014576',
		name: 'Centrepoint',
		number: '1014576',
		purpose: 'Housing and support for young people experiencing homelessness',
		tags: ['homelessness', 'youth', 'housing', 'education'],
		income: 45000000,
		postcode: 'EC2A 1NE',
		lat: 51.5208,
		lng: -0.0857,
		area: 'London'
	},
	{
		id: 'GB-CHC-1142811',
		name: 'City Harvest',
		number: '1142811',
		purpose: 'Redistributing surplus food to community organisations',
		tags: ['food', 'poverty', 'community', 'environment'],
		income: 3500000,
		postcode: 'E14 9GE',
		lat: 51.5065,
		lng: -0.0192,
		area: 'London'
	},
	{
		id: 'GB-CHC-1081840',
		name: 'St Mungo\'s',
		number: '1081840',
		purpose: 'Support and housing for people who are homeless or at risk',
		tags: ['homelessness', 'housing', 'health', 'community'],
		income: 100000000,
		postcode: 'E1 6HU',
		lat: 51.5175,
		lng: -0.0721,
		area: 'London'
	},
	{
		id: 'GB-CHC-290992',
		name: 'Refugee Council',
		number: '290992',
		purpose: 'Support and integration services for refugees',
		tags: ['refugees', 'advice', 'migration', 'community'],
		income: 20000000,
		postcode: 'E15 2SP',
		lat: 51.5378,
		lng: -0.0098,
		area: 'London'
	},
	{
		id: 'GB-CHC-1121661',
		name: 'Hackney Foodbank',
		number: '1121661',
		purpose: 'Emergency food and support for people in crisis in Hackney',
		tags: ['food', 'poverty', 'community', 'local'],
		income: 800000,
		postcode: 'E8 1DY',
		lat: 51.5472,
		lng: -0.0558,
		area: 'London'
	},
	{
		id: 'GB-CHC-1142812',
		name: 'Tower Hamlets Community Advice Network',
		number: '1149999',
		purpose: 'Local advice on benefits, housing and debt (demo seed)',
		tags: ['advice', 'benefits', 'housing', 'debt', 'local'],
		income: 180000,
		postcode: 'E2 7DG',
		lat: 51.5254,
		lng: -0.0711,
		area: 'London'
	},
	{
		id: 'GB-CHC-1150001',
		name: 'Bethnal Green Youth Arts Collective',
		number: '1150001',
		purpose: 'Creative workshops and mentoring for young people (demo seed)',
		tags: ['youth', 'arts', 'education', 'community', 'local'],
		income: 95000,
		postcode: 'E2 6EH',
		lat: 51.5271,
		lng: -0.0615,
		area: 'London'
	},
	{
		id: 'GB-CHC-1150002',
		name: 'East London Mental Health Peer Network',
		number: '1150002',
		purpose: 'Peer support groups for adults with mental health needs (demo seed)',
		tags: ['mental-health', 'health', 'community', 'peer-support', 'local'],
		income: 210000,
		postcode: 'E1 1BU',
		lat: 51.5155,
		lng: -0.0612,
		area: 'London'
	},
	{
		id: 'GB-CHC-1150003',
		name: 'Newham Family Learning Hub',
		number: '1150003',
		purpose: 'Parenting courses and school-readiness support (demo seed)',
		tags: ['children', 'education', 'families', 'community', 'local'],
		income: 160000,
		postcode: 'E15 1XF',
		lat: 51.5432,
		lng: 0.0051,
		area: 'London'
	},
	{
		id: 'GB-CHC-1150004',
		name: 'Southwark Digital Inclusion Project',
		number: '1150004',
		purpose: 'Helping older residents get online safely (demo seed)',
		tags: ['older-people', 'digital', 'education', 'community', 'local'],
		income: 120000,
		postcode: 'SE1 0AA',
		lat: 51.5045,
		lng: -0.0972,
		area: 'London'
	},
	{
		id: 'GB-CHC-1150005',
		name: 'Leeds Asylum Support Circle',
		number: '1150005',
		purpose: 'Welcome, advice and English conversation for new arrivals (demo seed)',
		tags: ['refugees', 'advice', 'migration', 'community', 'local'],
		income: 140000,
		postcode: 'LS1 4DY',
		lat: 53.7965,
		lng: -1.5471,
		area: 'Leeds'
	},
	{
		id: 'GB-CHC-1150006',
		name: 'Bristol Community Food Collective',
		number: '1150006',
		purpose: 'Surplus food redistribution and community meals (demo seed)',
		tags: ['food', 'poverty', 'community', 'environment', 'local'],
		income: 275000,
		postcode: 'BS1 4DJ',
		lat: 51.4505,
		lng: -2.5943,
		area: 'Bristol'
	}
];

export function incomeBand(income: number): string {
	if (income < 100_000) return 'Under £100k';
	if (income < 500_000) return '£100k–£500k';
	if (income < 1_000_000) return '£500k–£1m';
	if (income < 10_000_000) return '£1m–£10m';
	return 'Over £10m';
}

export function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
	const toRad = (d: number) => (d * Math.PI) / 180;
	const R = 6371;
	const dLat = toRad(b.lat - a.lat);
	const dLng = toRad(b.lng - a.lng);
	const lat1 = toRad(a.lat);
	const lat2 = toRad(b.lat);
	const h =
		Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
	return 2 * R * Math.asin(Math.sqrt(h));
}

export function tagOverlap(a: string[], b: string[]) {
	const set = new Set(a);
	return b.filter((t) => set.has(t)).length;
}
