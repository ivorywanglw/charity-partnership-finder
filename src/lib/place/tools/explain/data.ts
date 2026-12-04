/**
 * Figures for "Explain this area". ILLUSTRATIVE: values come from `fakeBoroughValues`.
 * The shape matches the future API ("get indicator values for an area"), which will return
 * the area's and London's numerator and denominator already computed by the pipeline.
 * Replace the body of `getAreaFigures` with that call; the component and templates stay.
 */
import { ILLUSTRATIVE, fakeBoroughValues, LONDON_BOROUGHS } from '../../fake.js';
import type { Provenance, SelectedArea } from '../../types.js';

/** A rate with its parts. `rate` is numerator / denominator, null when either part is missing. */
export type Count = { numerator: number | null; denominator: number | null; rate: number | null };

const count = (numerator: number | null, denominator: number | null): Count => ({
	numerator,
	denominator,
	rate: numerator !== null && denominator ? numerator / denominator : null
});

export type AreaFigure = {
	indicatorId: string;
	label: string;
	/** Completes "{n} of {d} {base} ({rate}) …", e.g. "are aged 65 and over". */
	predicate: string;
	/** What the denominator counts, e.g. "residents" or "households". */
	base: string;
	area: Count;
	/** London total, summed from borough numerators and denominators (never averaged from rates). */
	london: Count;
	period: string;
	provenance: Provenance;
};

export type AreaFigures = {
	requested: SelectedArea;
	/** The borough the figures describe, or null when the area could not be placed in one. */
	shownFor: { code: string; name: string } | null;
	figures: AreaFigure[];
	illustrative: boolean;
};

type IndicatorSpec = Omit<AreaFigure, 'area' | 'london' | 'provenance'> & { standIn: string };

const INDICATORS: IndicatorSpec[] = [
	{
		indicatorId: 'age_65_plus',
		label: 'Aged 65 and over',
		predicate: 'are aged 65 and over',
		base: 'residents',
		period: 'Census 2021',
		standIn: 'Census 2021 TS007 (age)'
	},
	{
		indicatorId: 'bad_health',
		label: 'Bad or very bad health',
		predicate: 'report bad or very bad health',
		base: 'residents',
		period: 'Census 2021',
		standIn: 'Census 2021 TS037 (general health)'
	},
	{
		indicatorId: 'unpaid_care',
		label: 'Provides unpaid care',
		predicate: 'provide unpaid care',
		base: 'residents',
		period: 'Census 2021',
		standIn: 'Census 2021 TS039 (unpaid care)'
	},
	{
		indicatorId: 'no_car',
		label: 'No car or van',
		predicate: 'have no car or van',
		base: 'households',
		period: 'Census 2021',
		standIn: 'Census 2021 TS045 (car or van availability)'
	}
];

const longestFirst = [...LONDON_BOROUGHS].sort((a, b) => b.name.length - a.name.length);

/**
 * The borough an area sits in. Boroughs match by code; LSOA and MSOA names start with their
 * borough's name ("Tower Hamlets 012B"), so smaller areas match by that prefix.
 */
export function boroughForArea(area: SelectedArea): { code: string; name: string } | null {
	const byCode = LONDON_BOROUGHS.find((b) => b.code === area.code);
	if (byCode) return { code: byCode.code, name: byCode.name };
	const byName = longestFirst.find((b) => area.name === b.name || area.name.startsWith(`${b.name} `));
	return byName ? { code: byName.code, name: byName.name } : null;
}

export async function getAreaFigures(area: SelectedArea): Promise<AreaFigures> {
	const borough = boroughForArea(area);
	const figures: AreaFigure[] = INDICATORS.map(({ standIn, ...spec }) => {
		const values = fakeBoroughValues(spec.indicatorId);
		const known = values.filter((v) => v.numerator !== null && v.denominator !== null);
		const row = borough ? values.find((v) => v.code === borough.code) : undefined;
		return {
			...spec,
			area: count(row?.numerator ?? null, row?.denominator ?? null),
			london: count(
				known.reduce((sum, v) => sum + (v.numerator ?? 0), 0),
				known.reduce((sum, v) => sum + (v.denominator ?? 0), 0)
			),
			provenance: {
				...ILLUSTRATIVE,
				source_id: `illustrative:${spec.indicatorId}`,
				title: `Illustrative stand-in for ${standIn}`,
				resolution: 'borough'
			}
		};
	});
	return { requested: area, shownFor: borough, figures, illustrative: true };
}
