/** Display helpers for Needs vs provision. Pure functions. "No data" is never shown as zero. */
import type { AreaValueStatus } from '#lib/place/real/indicators.js';
import type { AreaLevel, EvidenceType } from '#lib/place/types.js';
import type { AreaValue, IndicatorUnit, Measure } from './data.js';

export const NO_DATA = 'No data';

const counts = new Intl.NumberFormat('en-GB');
const oneDecimal = new Intl.NumberFormat('en-GB', {
	minimumFractionDigits: 1,
	maximumFractionDigits: 1
});
const twoDecimals = new Intl.NumberFormat('en-GB', {
	minimumFractionDigits: 2,
	maximumFractionDigits: 2
});

const isValue = (v: number | null | undefined): v is number =>
	typeof v === 'number' && Number.isFinite(v);

export function formatCount(n: number | null | undefined): string {
	return isValue(n) ? counts.format(n) : NO_DATA;
}

/** The number alone, without a % or "per 1,000" suffix. A value that rounds to zero never shows "-0". */
function bare(value: number, unit: IndicatorUnit): string {
	let text: string;
	switch (unit) {
		case 'percent':
			text = (value * 100).toFixed(1);
			break;
		case 'per_1000':
		case 'average_rank':
			text = oneDecimal.format(value);
			break;
		case 'score':
			text = twoDecimals.format(value);
			break;
		default:
			text = counts.format(Math.round(value));
	}
	return /^-[0.,]+$/.test(text) ? text.slice(1) : text;
}

function suffixed(text: string, unit: IndicatorUnit): string {
	if (unit === 'percent') return `${text}%`;
	if (unit === 'per_1000') return `${text} per 1,000`;
	return text;
}

/**
 * 0.142 percent → "14.2%"; 14.2 per_1000 → "14.2 per 1,000" (already per 1,000); 3375 rank →
 * "3,375"; 23.456 score → "23.46"; null → "No data".
 */
export function formatValue(value: number | null | undefined, unit: IndicatorUnit): string {
	if (!isValue(value)) return NO_DATA;
	return suffixed(bare(value, unit), unit);
}

/** A legend range, e.g. "3.1% to 4.5%", "2.0 to 4.5 per 1,000" or "1 to 3". */
export function formatRange(min: number, max: number, unit: IndicatorUnit): string {
	const a = bare(min, unit);
	const b = bare(max, unit);
	if (a === b) return suffixed(a, unit);
	if (unit === 'percent') return `${a}% to ${b}%`;
	return suffixed(`${a} to ${b}`, unit);
}

/** "3,210 of 22,600 residents", or "No data". */
export function formatFraction(
	numerator: number | null,
	denominator: number | null,
	label: string | null
): string {
	if (!isValue(numerator) || !isValue(denominator)) return NO_DATA;
	return `${counts.format(numerator)} of ${counts.format(denominator)}${label ? ` ${label}` : ''}`;
}

/** True when the row has a rate's numerator and denominator to show. */
export function hasFraction(
	row: Pick<AreaValue, 'numerator' | 'denominator'> | null | undefined,
	measure: Measure
): boolean {
	return (
		!!row && measure.denominator_noun !== null && isValue(row.numerator) && isValue(row.denominator)
	);
}

/** Value with its numerator and denominator when it is a rate: "14.2% (3,210 of 22,600 residents)". */
export function describeValue(
	row: Pick<AreaValue, 'numerator' | 'denominator' | 'value'> | null | undefined,
	measure: Measure
): string {
	if (!row || !isValue(row.value)) return NO_DATA;
	const value = formatValue(row.value, measure.unit);
	if (!hasFraction(row, measure)) return value;
	return `${value} (${formatFraction(row.numerator, row.denominator, measure.denominator_noun)})`;
}

/**
 * London rate pooled from areas with a numerator and denominator (sum / sum × multiplier), never an
 * average of rates. null when no area has both, or when the indicator is not a ratio (no multiplier).
 */
export function aggregateRate(
	rows: readonly Pick<AreaValue, 'numerator' | 'denominator'>[],
	multiplier: number | null = 1
): { numerator: number; denominator: number; value: number | null } | null {
	if (multiplier === null) return null;
	let numerator = 0;
	let denominator = 0;
	let any = false;
	for (const r of rows) {
		if (!isValue(r.numerator) || !isValue(r.denominator)) continue;
		numerator += r.numerator;
		denominator += r.denominator;
		any = true;
	}
	if (!any) return null;
	return {
		numerator,
		denominator,
		value: denominator > 0 ? (numerator / denominator) * multiplier : null
	};
}

/**
 * "% of usual residents", "per 1,000 households", or the source's unit for scores and ranks. Uses
 * the short denominator; show `denominator_label` in full wherever its caveats matter.
 */
export function measureLabel(measure: Measure): string {
	if (measure.unit === 'percent') {
		const rest = measure.unit_label.replace(/^proportion \(0-1\)\s*/i, '');
		if (/^of\s/i.test(rest)) return `% ${rest}`;
		return measure.denominator_noun ? `% of ${measure.denominator_noun}` : '%';
	}
	return measure.unit_label;
}

/** Short reason for tooltips: "suppressed by the source". */
export function noDataShort(status: AreaValueStatus): string {
	return status === 'suppressed'
		? 'suppressed by the source'
		: status === 'missing'
			? 'not available from the source'
			: status === 'absent'
				? 'not published for this area'
				: '';
}

/** Why an area shows "No data". */
export function noDataReason(status: AreaValueStatus, note?: string): string {
	const base =
		status === 'suppressed'
			? 'Suppressed by the source to protect privacy.'
			: status === 'missing'
				? 'Listed by the source without a value.'
				: status === 'absent'
					? 'The source publishes no value for this area.'
					: '';
	return note ? `${base} Source note: ${note}.`.trim() : base;
}

export const LEVEL_SINGULAR: Record<AreaLevel, string> = {
	borough: 'Borough',
	ward: 'Ward',
	msoa: 'MSOA',
	lsoa: 'Neighbourhood (LSOA)'
};

export const LEVEL_PLURAL: Record<AreaLevel, string> = {
	borough: 'boroughs',
	ward: 'wards',
	msoa: 'MSOAs',
	lsoa: 'LSOAs'
};

/** Toggle label for an indicator's native, finer-than-borough level. */
export const LEVEL_DETAIL: Record<AreaLevel, string> = {
	borough: 'Boroughs',
	ward: 'Wards',
	msoa: 'MSOAs',
	lsoa: 'Neighbourhoods (LSOA)'
};

/** What one area at the level is, for hints. */
export const LEVEL_HINT: Record<AreaLevel, string> = {
	borough: 'Showing boroughs.',
	ward: 'Showing electoral wards, about 700 across London.',
	msoa: 'Showing MSOAs, areas of 5,000 to 15,000 residents.',
	lsoa: 'Showing LSOAs, neighbourhoods of about 1,500 people.'
};

export const LEVEL_COUNT: Record<AreaLevel, string> = {
	borough: '33 boroughs',
	ward: 'about 700 wards',
	msoa: 'about 1,000 MSOAs',
	lsoa: 'about 5,000 LSOAs'
};

export const EVIDENCE_LABEL: Record<EvidenceType, string> = {
	administrative_count: 'Administrative count',
	survey_estimate: 'Census or survey estimate',
	modelled_estimate: 'Modelled estimate',
	composite_index: 'Composite index',
	reference_geography: 'Reference geography',
	directory_listing: 'Directory listing',
	registered_address: 'Registered address',
	illustrative: 'Illustrative'
};

/** "1 borough", "7 MSOAs". */
export function areaCount(n: number, level: AreaLevel): string {
	const plural = LEVEL_PLURAL[level];
	const word = n === 1 ? plural.replace(/s$/, '') : plural;
	return `${counts.format(n)} ${word}`;
}
