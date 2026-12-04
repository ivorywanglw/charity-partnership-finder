/**
 * Plain-English templates for "Explain this area". They only repeat figures in `AreaFigures`
 * (formatted, never recalculated or invented) and compare two of them in words.
 */
import type { Provenance } from '../../types.js';
import type { AreaFigure, AreaFigures, Count } from './data.js';

export type Sentence = { indicatorId: string; label: string; text: string; provenance: Provenance };
export type Narrative = { intro: string; sentences: Sentence[]; limitations: string[] };

/** Rates closer than this (as a fraction, 0.005 = 0.5 percentage points) read as "about the same". */
export const SAME_WITHIN = 0.005;

export const formatNumber = (n: number) => n.toLocaleString('en-GB');
export const formatRate = (r: number) => `${(r * 100).toFixed(1)}%`;

const hasData = (c: Count): c is { numerator: number; denominator: number; rate: number } =>
	c.numerator !== null && c.denominator !== null && c.rate !== null;

const LEVEL: Record<string, string> = {
	lsoa: 'a neighbourhood (LSOA)',
	msoa: 'a neighbourhood (MSOA)',
	ward: 'a ward'
};

export function compareWord(area: number, london: number): string {
	if (Math.abs(area - london) < SAME_WITHIN) return 'about the same as';
	return area > london ? 'higher than' : 'lower than';
}

function sentence(f: AreaFigure, place: string): string {
	if (!hasData(f.area)) return `No data for "${f.label}" in ${place}.`;
	const head = `In ${place}, ${formatNumber(f.area.numerator)} of ${formatNumber(f.area.denominator)} ${f.base} (${formatRate(f.area.rate)}) ${f.predicate}.`;
	if (!hasData(f.london)) return `${head} There is no London figure to compare with.`;
	return `${head} That is ${compareWord(f.area.rate, f.london.rate)} the London figure of ${formatRate(f.london.rate)} (${formatNumber(f.london.numerator)} of ${formatNumber(f.london.denominator)}).`;
}

export function narrate(data: AreaFigures): Narrative {
	const { requested, shownFor } = data;
	const limitations = [
		...(data.illustrative ? ['These figures are illustrative, not real data.'] : []),
		'Borough figures hide differences between neighbourhoods.',
		'Each figure describes one period, shown in its source; things may have changed since.',
		"A difference from the London figure is worth investigating further with local partners and the council's needs assessment. It is not a conclusion on its own."
	];

	if (!shownFor) {
		return {
			intro: `${requested.name} could not be matched to a London borough, so there are no figures to explain yet.`,
			sentences: [],
			limitations
		};
	}

	const intro =
		requested.code === shownFor.code
			? `Figures for ${shownFor.name}, each compared with London as a whole.`
			: `${requested.name} is ${LEVEL[requested.level] ?? 'an area'} in ${shownFor.name}. Figures for areas this small are not available yet, so these are for the whole of ${shownFor.name}.`;

	return {
		intro,
		sentences: data.figures.map((f) => ({
			indicatorId: f.indicatorId,
			label: f.label,
			text: sentence(f, shownFor.name),
			provenance: f.provenance
		})),
		limitations
	};
}
