/** Text for raw values. Rates always carry their numerator and denominator; missing is "No data". */
import type { Activity, ExpansionRow, NeedIndicator } from './data.js';

export const NO_DATA = 'No data';

const int = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 0 });
const isNum = (v: number | null | undefined): v is number =>
	typeof v === 'number' && Number.isFinite(v);

export function formatInt(n: number | null | undefined): string {
	return isNum(n) ? int.format(n) : NO_DATA;
}

export function formatPercent(rate: number | null | undefined): string {
	return isNum(rate) ? `${(rate * 100).toFixed(1)}%` : NO_DATA;
}

export function formatPer10k(v: number | null | undefined): string {
	return isNum(v) ? v.toFixed(1) : NO_DATA;
}

/** Up to `digits` decimals, grouped thousands. */
function formatDecimal(v: number, digits: number): string {
	return new Intl.NumberFormat('en-GB', { maximumFractionDigits: digits }).format(v);
}

/** Whether the indicator is a rate, so its numerator and denominator must be shown with it. */
export function isRate(indicator: NeedIndicator): boolean {
	return indicator.valueType === 'proportion' || indicator.valueType === 'rate_per_1000';
}

/** A need value in the indicator's own unit: "4.9%", "2.4 per 1,000 households", "1,663 children", "30.27". */
export function formatNeedValue(v: number | null | undefined, indicator: NeedIndicator): string {
	if (!isNum(v)) return NO_DATA;
	switch (indicator.valueType) {
		case 'proportion':
			return formatPercent(v);
		case 'rate_per_1000':
			return `${formatDecimal(v, 1)} ${indicator.unit}`;
		case 'count':
			return `${int.format(v)} ${indicator.unit}`;
		case 'average_rank':
		case 'rank':
		case 'decile':
			return int.format(v);
		case 'score':
		default:
			return formatDecimal(v, Math.abs(v) < 1 ? 3 : 2);
	}
}

/** Short axis tick for a need value. `step` is the tick spacing. */
export function formatNeedTick(v: number, indicator: NeedIndicator, step: number): string {
	if (indicator.valueType === 'proportion') return `${(v * 100).toFixed(step < 0.01 ? 1 : 0)}%`;
	const digits = step >= 1 ? 0 : Math.min(4, Math.ceil(-Math.log10(step)));
	return formatDecimal(v, digits);
}

/** Why a need value is missing, for the table and tooltips. */
export function needStatusNote(row: ExpansionRow): string | null {
	switch (row.need.status) {
		case 'suppressed':
			return 'suppressed by the source';
		case 'missing':
			return 'not available from the source';
		case 'absent':
			return 'not published for this borough';
		default:
			return null;
	}
}

/**
 * "4.9% (10,674 of 218,862)" for a rate, "1,663 children" for a count, "30.27" for a score, or
 * "No data". A rate published without its counts says so rather than hiding it.
 */
export function needText(row: ExpansionRow, indicator: NeedIndicator): string {
	const { numerator, denominator, value } = row.need;
	if (!isNum(value)) return NO_DATA;
	const shown = formatNeedValue(value, indicator);
	if (!isRate(indicator)) return shown;
	if (!isNum(numerator) || !isNum(denominator))
		return `${shown} (numerator and denominator not published)`;
	return `${shown} (${formatInt(numerator)} of ${formatInt(denominator)})`;
}

/** For a rate, what its numerator and denominator count: "Usual residents aged 65+ of all usual residents". */
export function needCountsLabel(indicator: NeedIndicator): string | null {
	const { numeratorLabel: num, denominatorLabel: den } = indicator;
	if (!isRate(indicator) || !num || !den) return null;
	return `${num} of ${den.charAt(0).toLowerCase()}${den.slice(1)}`;
}

/** "4.1 per 10,000 residents (52 charities of 127,000 residents)" or "No data". */
export function provisionText(row: ExpansionRow): string {
	const { count, residents, per10k } = row.provision;
	if (per10k === null || count === null || residents === null) return NO_DATA;
	const noun = count === 1 ? 'charity' : 'charities';
	return `${formatPer10k(per10k)} per 10,000 residents (${formatInt(count)} ${noun} of ${formatInt(residents)} residents)`;
}

/** "52 of the 1,102 local charities listing the borough are tagged Health" or null. */
export function provisionShareText(row: ExpansionRow, activity: Activity): string | null {
	const { count, localTotal } = row.provision;
	if (count === null || localTotal === null) return null;
	const verb = count === 1 ? 'is' : 'are';
	return `${formatInt(count)} of the ${formatInt(localTotal)} local charities listing the borough ${verb} tagged ${activity.label} (UK-CAT ${activity.code})`;
}

/** Every borough is counted from declared areas of operation (`ProvisionSource` is `declared_area`). */
export function provisionSourceLabel(nationalExcluded: boolean): string {
	return nationalExcluded
		? 'Charities whose declared area of operation lists the borough (national and London-wide charities excluded)'
		: 'Charities whose declared area of operation includes the borough';
}
