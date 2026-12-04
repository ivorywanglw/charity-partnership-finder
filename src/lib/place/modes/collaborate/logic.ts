/**
 * Pure Collaborate logic: types, reason groups, ordering, CSV and map layers.
 * No data access here, so it can be tested on fixtures and reused once real data lands.
 *
 * Rules (docs/specs/collaboration-suggestions.md):
 * - No composite score and no ranking across groups. Inside a group, order is by that
 *   group's own raw value, and the UI states which value (see `orderNote`).
 * - National charities are hidden unless the user switches them on.
 * - Board links are a count only. No type here has a field for a person's name or ID.
 */
import { ILLUSTRATIVE } from '#lib/place/fake.js';
import type { LineLayer, PlaceLayer, PointLayer, Provenance } from '#lib/place/types.js';

export type ReasonKind =
	| 'same_area_different_work'
	| 'fills_gap'
	| 'referral'
	| 'shared_funders'
	| 'shared_board'
	| 'local_hub';

/** Relationship status from the Place data model. */
export type RelationshipStatus = 'documented' | 'calculated' | 'inferred';

export type Reason = {
	kind: ReasonKind;
	status: RelationshipStatus;
	/** One or two plain sentences saying what the evidence is. */
	evidence: string;
	sourceLabel: string;
	sourceUrl: string;
	/** The group's own value, used for ordering inside the group. */
	rawValue: number;
	rawValueLabel: string;
	/** Inferred reasons only: confidence of the name or website match, 0 to 1. */
	confidence?: number;
};

export type SuggestedCharity = {
	id: string;
	name: string;
	number: string;
	/** A service location in a declared operating borough. Never a registered address. */
	lat: number;
	lng: number;
	/** Declared operating boroughs. */
	boroughs: string[];
	national: boolean;
	type: 'charity' | 'cvs' | 'community_foundation';
	activityLabel: string;
};

/** A funder that already funded one or both of the pair (Collaborate × Funding warm route). */
export type WarmRoute = {
	scope: 'one' | 'both';
	funder: string;
	/** Plain-language note, e.g. "Funded both of you (2022, 2024)". */
	note: string;
	status: 'documented';
	sourceLabel: string;
	sourceUrl: string;
};

export type Suggestion = {
	charity: SuggestedCharity;
	reasons: Reason[];
	warmRoute: WarmRoute | null;
	illustrative: boolean;
};

export type ReasonMeta = {
	kind: ReasonKind;
	title: string;
	description: string;
	status: RelationshipStatus;
	/** Name of the raw value that orders this group. */
	rawValueLabel: string;
	direction: 'asc' | 'desc';
	/** How the order reads, e.g. "most first". */
	orderText: string;
	/** Where the real data will come from. */
	plannedSource: string;
};

export type ReasonGroup = ReasonMeta & {
	items: Suggestion[];
	/** Extra borough-level line, e.g. the need × provision gap. */
	context: string | null;
	provenance: Provenance[];
	illustrative: boolean;
};

export type CollaborationQuery = {
	/** Borough code (ONS LAD 2021). */
	borough: string;
	periodYears: number;
	includeNational: boolean;
};

export type MapAnchor = { lat: number; lng: number; label: string };

export type CollaborationResult = {
	focusId: string;
	borough: { code: string; name: string };
	periodYears: number;
	includeNational: boolean;
	/** The focus charity's own service location in this borough, used as the map anchor. */
	focusServiceLocation: MapAnchor;
	groups: ReasonGroup[];
	/** National charities left out because the toggle is off. */
	hiddenNational: number;
	illustrative: boolean;
};

export const STATUS_LABEL: Record<RelationshipStatus, string> = {
	documented: 'Documented',
	calculated: 'Calculated',
	inferred: 'Inferred'
};

export const STATUS_COLOR: Record<RelationshipStatus, string> = {
	documented: '#0f766e',
	calculated: '#3b6a9a',
	inferred: '#b45309'
};

export const REASON_GROUPS: ReasonMeta[] = [
	{
		kind: 'same_area_different_work',
		title: 'Same area, different work',
		description: 'Works in the same borough on an activity that sits next to yours.',
		status: 'calculated',
		rawValueLabel: 'Operating boroughs in common',
		direction: 'desc',
		orderText: 'most first',
		plannedSource: 'Organisations (declared operating areas, UK-CAT tags) and the complementary activities table'
	},
	{
		kind: 'fills_gap',
		title: 'Fills a gap where you work',
		description:
			'In a borough where need is high and relevant provision is low, this charity provides the missing activity.',
		status: 'calculated',
		rawValueLabel: 'Service locations in the borough',
		direction: 'desc',
		orderText: 'most first',
		plannedSource: 'Borough provision, need indicators and the need ↔ activity mapping'
	},
	{
		kind: 'referral',
		title: 'Services you could refer to',
		description: 'Its listed services sit near yours and serve an overlapping group.',
		status: 'inferred',
		rawValueLabel: 'Distance from your nearest service (km)',
		direction: 'asc',
		orderText: 'nearest first',
		plannedSource: 'Open Sessions and CQC service listings, matched by name or website'
	},
	{
		kind: 'shared_funders',
		title: 'Funded by the same funders',
		description: 'Received grants from funders who also fund you. A possible co-applicant.',
		status: 'documented',
		rawValueLabel: 'Funders in common',
		direction: 'desc',
		orderText: 'most first',
		plannedSource: '360Giving grants in the funder module grant library'
	},
	{
		kind: 'shared_board',
		title: 'Already connected through the board',
		description: 'Shares one or more trustees with you. Shown as a count only, never names.',
		status: 'documented',
		rawValueLabel: 'Shared trustees (count only)',
		direction: 'desc',
		orderText: 'most first',
		plannedSource: 'Charity Commission register, shared-trustee counts'
	},
	{
		kind: 'local_hub',
		title: 'Local hub nearby',
		description:
			'A council for voluntary service or community foundation covering this borough. It can broker introductions.',
		status: 'documented',
		rawValueLabel: 'Boroughs covered',
		direction: 'asc',
		orderText: 'most local first',
		plannedSource: 'NAVCA members and UK Community Foundations'
	}
];

export const REASON_META = Object.fromEntries(REASON_GROUPS.map((m) => [m.kind, m])) as Record<
	ReasonKind,
	ReasonMeta
>;

/** The sentence the UI shows above each group, naming the value that orders it. */
export function orderNote(meta: ReasonMeta): string {
	return `Ordered by ${meta.rawValueLabel.toLowerCase()}, ${meta.orderText}. There is no combined score.`;
}

export function reasonOf(s: Suggestion, kind: ReasonKind): Reason | undefined {
	return s.reasons.find((r) => r.kind === kind);
}

export function formatRawValue(r: Pick<Reason, 'kind' | 'rawValue'>): string {
	return r.kind === 'referral' ? `${r.rawValue.toFixed(1)} km` : String(r.rawValue);
}

/** National charities are hidden unless the toggle is on. */
export function visibleSuggestions(items: Suggestion[], includeNational: boolean): Suggestion[] {
	return includeNational ? items : items.filter((s) => !s.charity.national);
}

/** Order items by the group's own raw value (direction from the group), then by name. */
export function sortByGroupValue(items: Suggestion[], meta: ReasonMeta): Suggestion[] {
	const sign = meta.direction === 'asc' ? 1 : -1;
	return [...items].sort((a, b) => {
		const va = reasonOf(a, meta.kind)?.rawValue ?? 0;
		const vb = reasonOf(b, meta.kind)?.rawValue ?? 0;
		return va === vb ? a.charity.name.localeCompare(b.charity.name) : sign * (va - vb);
	});
}

/** One group per reason, always in the same fixed order. A charity can appear in several groups. */
export function buildGroups(
	suggestions: Suggestion[],
	opts: { includeNational: boolean },
	contexts: Partial<Record<ReasonKind, string | null>> = {}
): ReasonGroup[] {
	const visible = visibleSuggestions(suggestions, opts.includeNational);
	return REASON_GROUPS.map((meta) => {
		const items = visible
			.filter((s) => reasonOf(s, meta.kind))
			.map((s) => ({
				...s,
				// The group's own reason first; the others follow as extra context.
				reasons: [...s.reasons].sort((a, b) => Number(b.kind === meta.kind) - Number(a.kind === meta.kind))
			}));
		// Illustrative until real data lands; swap the provenance per group then.
		const provenance: Provenance[] = [ILLUSTRATIVE];
		return {
			...meta,
			items: sortByGroupValue(items, meta),
			context: contexts[meta.kind] ?? null,
			provenance,
			illustrative: provenance.some((p) => p.evidence_type === 'illustrative') || items.some((s) => s.illustrative)
		};
	});
}

export const CSV_COLUMNS = [
	'group',
	'charity_name',
	'charity_number',
	'works_in',
	'national',
	'order_value_label',
	'order_value',
	'status',
	'evidence',
	'source',
	'source_url',
	'other_reasons',
	'illustrative'
] as const;

function csvCell(value: string | number | boolean): string {
	let s = String(value);
	// Spreadsheet formula guard: text starting with = + - @ is shown as text.
	if (typeof value === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
	return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** The group's table as CSV, one row per charity, in the same order as the UI. */
export function groupToCsv(group: ReasonGroup): string {
	const rows = group.items.map((s) => {
		const r = reasonOf(s, group.kind);
		return [
			group.title,
			s.charity.name,
			s.charity.number,
			s.charity.boroughs.join('; '),
			s.charity.national,
			group.rawValueLabel,
			r ? r.rawValue : '',
			r ? STATUS_LABEL[r.status] : '',
			r ? r.evidence : '',
			r ? r.sourceLabel : '',
			r ? r.sourceUrl : '',
			s.reasons
				.filter((x) => x.kind !== group.kind)
				.map((x) => REASON_META[x.kind].title)
				.join('; '),
			s.illustrative
		].map(csvCell);
	});
	return [CSV_COLUMNS.join(','), ...rows.map((r) => r.join(','))].join('\r\n') + '\r\n';
}

const slug = (s: string) =>
	s
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, '-')
		.replace(/^-|-$/g, '');

export function csvFilename(group: ReasonGroup, boroughName: string): string {
	return `collaborate-${slug(group.title)}-${slug(boroughName)}${group.illustrative ? '-illustrative' : ''}.csv`;
}

/**
 * Layers for "Show on map": a line from the focus charity's service location to the suggestion
 * (status drives the line style; inferred is drawn dashed), plus both points.
 * Coordinates are [lat, lng], as Leaflet expects.
 */
export function showOnMapLayers(from: MapAnchor, s: Suggestion, kind: ReasonKind): PlaceLayer[] {
	const meta = REASON_META[kind];
	const r = reasonOf(s, kind);
	const status = r?.status ?? meta.status;
	const weighted = kind === 'shared_board' || kind === 'shared_funders';
	const line: LineLayer = {
		kind: 'lines',
		id: 'collaborate:link',
		title: 'Collaboration link',
		order: 50,
		illustrative: s.illustrative,
		provenance: ILLUSTRATIVE,
		color: STATUS_COLOR[status],
		legend: [
			{ label: `${STATUS_LABEL[status]} link${status === 'inferred' ? ' (dashed)' : ''}`, swatch: 'line', color: STATUS_COLOR[status] }
		],
		lines: [
			{
				id: `collaborate:${s.charity.id}`,
				from: [from.lat, from.lng],
				to: [s.charity.lat, s.charity.lng],
				weight: weighted && r ? Math.max(1, r.rawValue) : 1,
				label: `${meta.title}: ${s.charity.name}${r ? ` (${r.rawValueLabel.toLowerCase()}: ${formatRawValue(r)})` : ''}`,
				status
			}
		]
	};
	const points: PointLayer = {
		kind: 'points',
		id: 'collaborate:points',
		title: 'Suggested charity',
		order: 40,
		illustrative: s.illustrative,
		provenance: ILLUSTRATIVE,
		caveat: 'Service locations in declared operating boroughs, not registered addresses.',
		colorByCategory: { focus: '#115e59', suggestion: STATUS_COLOR[status] },
		legend: [
			{ label: 'Your service', swatch: 'point', color: '#115e59' },
			{ label: 'Suggested charity', swatch: 'point', color: STATUS_COLOR[status] }
		],
		points: [
			{ id: 'collaborate:focus', lat: from.lat, lng: from.lng, label: from.label, category: 'focus' },
			{
				id: `collaborate:point:${s.charity.id}`,
				lat: s.charity.lat,
				lng: s.charity.lng,
				label: s.charity.name,
				category: 'suggestion',
				detail: `${meta.title} · ${STATUS_LABEL[status]}`
			}
		]
	};
	return [line, points];
}
