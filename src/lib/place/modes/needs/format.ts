/** Display helpers for Needs vs provision. Pure functions. "No data" is never shown as zero. */
import type { AreaLevel, EvidenceType } from '#lib/place/types.js';
import type { AreaValue, Indicator, IndicatorUnit, ProvisionBasis } from './data.js';

export const NO_DATA = 'No data';

const counts = new Intl.NumberFormat('en-GB');

const isValue = (v: number | null | undefined): v is number => typeof v === 'number' && Number.isFinite(v);

export function formatCount(n: number | null | undefined): string {
	return isValue(n) ? counts.format(n) : NO_DATA;
}

function scaled(value: number, unit: IndicatorUnit): string {
	return (unit === 'per_1000' ? value * 1000 : value * 100).toFixed(1);
}

/** 0.142 → "14.2%"; 0.0142 per_1000 → "14.2 per 1,000"; null → "No data". */
export function formatValue(value: number | null | undefined, unit: IndicatorUnit): string {
	if (!isValue(value)) return NO_DATA;
	return unit === 'per_1000' ? `${scaled(value, unit)} per 1,000` : `${scaled(value, unit)}%`;
}

/** A legend range, e.g. "3.1% to 4.5%" or "2.0 to 4.5 per 1,000". */
export function formatRange(min: number, max: number, unit: IndicatorUnit): string {
	const a = scaled(min, unit);
	const b = scaled(max, unit);
	const suffix = unit === 'per_1000' ? ' per 1,000' : '%';
	if (a === b) return unit === 'per_1000' ? `${a}${suffix}` : `${a}%`;
	return unit === 'per_1000' ? `${a} to ${b}${suffix}` : `${a}% to ${b}%`;
}

/** "3,210 of 22,600 residents", or "No data". */
export function formatFraction(numerator: number | null, denominator: number | null, label: string): string {
	if (!isValue(numerator) || !isValue(denominator)) return NO_DATA;
	return `${counts.format(numerator)} of ${counts.format(denominator)} ${label}`;
}

/** Value with its numerator and denominator: "14.2% (3,210 of 22,600 residents)". */
export function describeValue(
	row: Pick<AreaValue, 'numerator' | 'denominator' | 'value'> | null | undefined,
	indicator: Pick<Indicator, 'unit' | 'denominator_label'>
): string {
	if (!row || !isValue(row.value)) return NO_DATA;
	return `${formatValue(row.value, indicator.unit)} (${formatFraction(row.numerator, row.denominator, indicator.denominator_label)})`;
}

/** Pooled rate over areas that have both a numerator and a denominator. */
export function aggregateRate(
	rows: readonly Pick<AreaValue, 'numerator' | 'denominator'>[]
): { numerator: number; denominator: number; value: number | null } | null {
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
	return { numerator, denominator, value: denominator > 0 ? numerator / denominator : null };
}

export function measureLabel(indicator: Pick<Indicator, 'unit' | 'denominator_label'>): string {
	return indicator.unit === 'per_1000'
		? `per 1,000 ${indicator.denominator_label}`
		: `% of ${indicator.denominator_label}`;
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

export const BASIS_LABEL: Record<ProvisionBasis, string> = {
	open_referral: 'Open Referral UK services',
	declared_areas: "Charities' declared areas of operation"
};

/** Short form for table cells. */
export const BASIS_SHORT: Record<ProvisionBasis, string> = {
	open_referral: 'Open Referral UK',
	declared_areas: 'Declared areas'
};

/** "1 borough", "7 boroughs". */
export function areaCount(n: number, level: 'borough' | 'lsoa'): string {
	const word = level === 'lsoa' ? (n === 1 ? 'LSOA' : 'LSOAs') : n === 1 ? 'borough' : 'boroughs';
	return `${counts.format(n)} ${word}`;
}
