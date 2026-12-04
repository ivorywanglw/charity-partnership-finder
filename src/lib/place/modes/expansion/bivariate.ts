/**
 * Bivariate 3x3 classification for Expansion candidates: need tertile x provision tertile.
 * Pure: values in, classes out. Breaks are tertiles across the areas that have a value; missing
 * values (null) get no class and are shown as "No data", never as zero. No scores, no ranking.
 */

/** 0 = lower third, 1 = middle third, 2 = higher third. */
export type Tercile = 0 | 1 | 2;

/** Two break points: values <= breaks[0] are lower, <= breaks[1] middle, above are higher. */
export type Breaks = readonly [number, number];

export type BivariateCell = { need: Tercile; provision: Tercile };

const isNum = (v: number | null | undefined): v is number => typeof v === 'number' && Number.isFinite(v);

/** Linear-interpolation quantile of an ascending-sorted array (same as numpy's default). */
function quantile(sorted: number[], p: number): number {
	const h = (sorted.length - 1) * p;
	const lo = Math.floor(h);
	const hi = Math.ceil(h);
	return sorted[lo] + (sorted[hi] - sorted[lo]) * (h - lo);
}

/** Tertile breaks across every non-missing value. Null when there are no values at all. */
export function tercileBreaks(values: ReadonlyArray<number | null | undefined>): Breaks | null {
	const sorted = values.filter(isNum).sort((a, b) => a - b);
	if (sorted.length === 0) return null;
	return [quantile(sorted, 1 / 3), quantile(sorted, 2 / 3)];
}

/** Which third a value falls in. Null for a missing value or when there are no breaks. */
export function tercileOf(value: number | null | undefined, breaks: Breaks | null): Tercile | null {
	if (!isNum(value) || !breaks) return null;
	if (value <= breaks[0]) return 0;
	if (value <= breaks[1]) return 1;
	return 2;
}

/**
 * Colourblind-safe 3x3 bivariate palette (Joshua Stevens), indexed [need][provision].
 * Provision runs light grey to teal, need runs light grey to pink; both high is dark blue.
 */
export const BIVARIATE_COLORS: readonly (readonly [string, string, string])[] = [
	['#e8e8e8', '#ace4e4', '#5ac8c8'],
	['#dfb0d6', '#a5add3', '#5698b9'],
	['#be64ac', '#8c62aa', '#3b4994']
];

/** Fill for areas missing either value. A neutral grey, kept apart from every palette cell. */
export const NO_DATA_COLOR = '#9a9a9a';

const THIRD = ['lower', 'middle', 'higher'] as const;

export function bivariateColor(cell: BivariateCell | null): string {
	return cell ? BIVARIATE_COLORS[cell.need][cell.provision] : NO_DATA_COLOR;
}

/** Plain-language cell label, e.g. "Higher need, lower provision". */
export function bivariateLabel(cell: BivariateCell | null): string {
	if (!cell) return 'No data';
	const need = THIRD[cell.need];
	return `${need[0].toUpperCase()}${need.slice(1)} need, ${THIRD[cell.provision]} provision`;
}

export function thirdLabel(t: Tercile | null): string {
	return t === null ? 'No data' : `${THIRD[t][0].toUpperCase()}${THIRD[t].slice(1)} third`;
}

/** The cell worth investigating further: higher need, lower provision. */
export function isCandidateCell(cell: BivariateCell | null): boolean {
	return cell !== null && cell.need === 2 && cell.provision === 0;
}

export type Classified<T> = T & { cell: BivariateCell | null };

/**
 * Classify every row against London-wide tertiles of need and provision. A row with either value
 * missing gets `cell: null`. Breaks use only the rows that have that value.
 */
export function classifyBivariate<T>(
	rows: readonly T[],
	needOf: (row: T) => number | null | undefined,
	provisionOf: (row: T) => number | null | undefined
): { rows: Classified<T>[]; needBreaks: Breaks | null; provisionBreaks: Breaks | null } {
	const needBreaks = tercileBreaks(rows.map(needOf));
	const provisionBreaks = tercileBreaks(rows.map(provisionOf));
	return {
		needBreaks,
		provisionBreaks,
		rows: rows.map((row) => {
			const need = tercileOf(needOf(row), needBreaks);
			const provision = tercileOf(provisionOf(row), provisionBreaks);
			return { ...row, cell: need === null || provision === null ? null : { need, provision } };
		})
	};
}

/** Rows in the higher-need, lower-provision cell, alphabetical by name. Never ranked. */
export function candidateRows<T extends { name: string; cell: BivariateCell | null }>(rows: readonly T[]): T[] {
	return rows.filter((r) => isCandidateCell(r.cell)).sort((a, b) => a.name.localeCompare(b.name, 'en-GB'));
}
