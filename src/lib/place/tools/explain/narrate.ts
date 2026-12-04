/**
 * Plain-English templates for "Explain this area". They only repeat figures in `AreaFigures`
 * (formatted, never recalculated or invented) and compare two of them in words.
 */
import type { AreaLevel, Provenance } from '../../types.js';
import type { AreaFigure, AreaFigures, Count, Gap, RateUnit } from './data.js';

export type Sentence = {
	indicatorId: string;
	label: string;
	text: string;
	period: string;
	provenance: Provenance;
};
export type Narrative = { intro: string; sentences: Sentence[]; limitations: string[] };

/** Gaps closer than this read as "about the same": half a percentage point, or 0.5 per 1,000. */
export const SAME_WITHIN: Record<RateUnit, number> = { share: 0.005, per_1000: 0.5 };

export const formatNumber = (n: number) => n.toLocaleString('en-GB');
export const formatRate = (r: number, unit: RateUnit = 'share') =>
	unit === 'per_1000' ? `${r.toFixed(1)} per 1,000` : `${(r * 100).toFixed(1)}%`;

type WithRate = Count & { rate: number };
type WithParts = { numerator: number; denominator: number; rate: number };

const hasRate = (c: Count | null): c is WithRate => c !== null && c.rate !== null;
const hasParts = (c: Count): c is WithParts =>
	c.numerator !== null && c.denominator !== null && c.rate !== null;

const LEVEL: Record<AreaLevel, { one: string; many: string }> = {
	lsoa: { one: 'a neighbourhood (LSOA)', many: 'LSOAs' },
	msoa: { one: 'a neighbourhood (MSOA)', many: 'MSOAs' },
	ward: { one: 'a ward', many: 'wards' },
	borough: { one: 'a borough', many: 'boroughs' }
};

/** Short reason for an empty area figure, for table cells. */
export const GAP_SHORT: Record<Gap, string> = {
	not_published: 'Not published at this level',
	absent: 'Not published for this area',
	suppressed: 'Withheld by the source',
	missing: 'Not available from the source'
};

export function compareWord(area: number, other: number, unit: RateUnit = 'share'): string {
	if (Math.abs(area - other) < SAME_WITHIN[unit]) return 'about the same as';
	return area > other ? 'higher than' : 'lower than';
}

/** "15.0% (150 of 1,000)", or the rate alone when the source gives no counts. */
export function rateWithParts(c: WithRate, unit: RateUnit): string {
	const rate = formatRate(c.rate, unit);
	return hasParts(c) ? `${rate} (${formatNumber(c.numerator)} of ${formatNumber(c.denominator)})` : rate;
}

function statement(place: string, c: WithRate, f: AreaFigure): string {
	const rate = formatRate(c.rate, f.unit);
	if (hasParts(c)) {
		return `In ${place}, ${formatNumber(c.numerator)} of ${formatNumber(c.denominator)} ${f.base} (${rate}) ${f.predicate}.`;
	}
	return `In ${place}, ${rate} of ${f.base} ${f.predicate} (the source does not publish the counts).`;
}

function comparisons(c: WithRate, f: AreaFigure, boroughName: string | null): string {
	const parts: string[] = [];
	if (boroughName && hasRate(f.borough)) {
		parts.push(`${compareWord(c.rate, f.borough.rate, f.unit)} the ${boroughName} figure of ${rateWithParts(f.borough, f.unit)}`);
	}
	if (hasRate(f.london)) {
		parts.push(`${compareWord(c.rate, f.london.rate, f.unit)} the London figure of ${rateWithParts(f.london, f.unit)}`);
	}
	return parts.length ? ` That is ${parts.join(' and ')}.` : ' There is no London figure to compare with.';
}

function gapText(f: AreaFigure, place: string, level: AreaLevel): string {
	switch (f.areaGap) {
		case 'not_published':
			return `This figure is not published for single ${LEVEL[level].many}.`;
		case 'absent':
			return `The source publishes no figure for ${place}.`;
		case 'suppressed':
			return `The source withheld the figure for ${place} to protect privacy.`;
		case 'missing':
		default:
			return `The source lists ${place} without a figure.`;
	}
}

function sentence(f: AreaFigure, place: string, level: AreaLevel, boroughName: string): string {
	const isBorough = level === 'borough';
	if (hasRate(f.area)) {
		return statement(place, f.area, f) + comparisons(f.area, f, isBorough ? null : boroughName);
	}
	const why = gapText(f, place, level);
	if (!isBorough && hasRate(f.borough)) {
		return `${why} ${statement(`${boroughName} as a whole`, f.borough, f)}${comparisons(f.borough, f, null)}`;
	}
	return `No data for "${f.label}" in ${place}. ${why}`;
}

export function narrate(data: AreaFigures): Narrative {
	const { requested, borough, level } = data;
	const limitations = [
		'Borough figures hide differences between neighbourhoods, and small-area figures are estimates: small numbers can be unreliable.',
		'Borough and London comparisons add up numerators and denominators; rates are never averaged. London figures are worked out here from the 33 borough figures.',
		'Each figure describes one period, shown with it; things may have changed since.',
		"A difference from the borough or London figure is worth investigating further with local partners and the council's needs assessment. It is not a conclusion on its own.",
		...(data.unavailable.length
			? [`${data.unavailable.length} of the usual figures could not be loaded, so they are left out. Try again later.`]
			: [])
	];

	if (!borough || !level) {
		return {
			intro: `${requested.name} could not be matched to a London borough, so there are no figures to explain.`,
			sentences: [],
			limitations
		};
	}

	const place = level === 'borough' ? borough.name : requested.name;
	let intro: string;
	if (level === 'borough') {
		intro = `Figures for ${borough.name}, each compared with London as a whole.`;
	} else if (data.figures.some((f) => hasRate(f.area))) {
		intro = `${requested.name} is ${LEVEL[level].one} in ${borough.name}. Each figure is for ${requested.name} where the source publishes it for ${LEVEL[level].many}; otherwise it is for the whole of ${borough.name}, and says so.`;
	} else {
		intro = `${requested.name} is ${LEVEL[level].one} in ${borough.name}. None of these figures is available for ${requested.name} itself, so they are for the whole of ${borough.name}.`;
	}

	return {
		intro,
		sentences: data.figures.map((f) => ({
			indicatorId: f.indicatorId,
			label: f.label,
			text: sentence(f, place, level, borough.name),
			period: f.period,
			provenance: f.provenance
		})),
		limitations
	};
}
