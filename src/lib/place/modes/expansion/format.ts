/** Text for raw values. Rates always carry their numerator and denominator; missing is "No data". */
import type { ExpansionRow, NeedIndicator, ProvisionSource } from './data.js';

export const NO_DATA = 'No data';

const int = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 0 });

export function formatInt(n: number | null | undefined): string {
	return typeof n === 'number' && Number.isFinite(n) ? int.format(n) : NO_DATA;
}

export function formatPercent(rate: number | null | undefined): string {
	return typeof rate === 'number' && Number.isFinite(rate) ? `${(rate * 100).toFixed(1)}%` : NO_DATA;
}

export function formatPer10k(v: number | null | undefined): string {
	return typeof v === 'number' && Number.isFinite(v) ? v.toFixed(1) : NO_DATA;
}

/** "14.2% (3,210 of 22,600 residents)" or "No data". */
export function needText(row: ExpansionRow, indicator: NeedIndicator): string {
	const { numerator, denominator, rate } = row.need;
	if (rate === null || numerator === null || denominator === null) return NO_DATA;
	return `${formatPercent(rate)} (${formatInt(numerator)} of ${formatInt(denominator)} ${indicator.denominatorLabel})`;
}

/** "4.1 per 10,000 residents (52 services or charities; 127,000 residents)" or "No data". */
export function provisionText(row: ExpansionRow): string {
	const { count, residents, per10k } = row.provision;
	if (per10k === null || count === null || residents === null) return NO_DATA;
	const noun = count === 1 ? 'service or charity' : 'services or charities';
	return `${formatPer10k(per10k)} per 10,000 residents (${formatInt(count)} ${noun}; ${formatInt(residents)} residents)`;
}

export function provisionSourceLabel(source: ProvisionSource, nationalExcluded: boolean): string {
	if (source === 'service_directory') return 'Borough service directory';
	return nationalExcluded
		? 'Charities declaring they operate in the borough (national charities excluded)'
		: 'Charities declaring they operate in the borough';
}
