/**
 * Quantile classing for choropleths. Pure functions, no Svelte or DOM.
 * Missing values (null, NaN) never join a class: they get NO_DATA_COLOR and are counted apart,
 * so "No data" stays distinct from zero.
 */

/** Sequential palette, light to dark, in the workspace teal. */
export const SEQUENTIAL_PALETTE = ['#cdebe3', '#93d2c2', '#56b2a0', '#23877a', '#0b544d'] as const;

/** Warm grey, outside the palette's hue, for areas without a value. */
export const NO_DATA_COLOR = '#cbc5bd';

export type ClassBin = {
	index: number;
	/** Smallest and largest actual value in the class. */
	min: number;
	max: number;
	color: string;
	count: number;
};

export type Classification = {
	bins: ClassBin[];
	/** Inclusive upper bounds of every class but the last. */
	breaks: number[];
	noDataCount: number;
	colorByCode: Record<string, string>;
	/** Class index per code, or null for no data. */
	classByCode: Record<string, number | null>;
};

const isValue = (v: number | null | undefined): v is number => typeof v === 'number' && Number.isFinite(v);

/**
 * Quantile breaks for up to `k` classes (nearest-rank). Each break is an actual value and the
 * inclusive upper bound of its class. Ties and few distinct values give fewer classes, never empty ones.
 */
export function quantileBreaks(values: readonly number[], k = 5): number[] {
	const sorted = values.filter(isValue).sort((a, b) => a - b);
	if (sorted.length === 0 || k < 2) return [];
	const max = sorted[sorted.length - 1];
	const breaks: number[] = [];
	for (let i = 1; i < k; i++) {
		const b = sorted[Math.max(0, Math.ceil((sorted.length * i) / k) - 1)];
		if (b < max && (breaks.length === 0 || b > breaks[breaks.length - 1])) breaks.push(b);
	}
	return breaks;
}

/** Class index for a value: the first break it does not exceed, else the last class. */
export function classify(value: number, breaks: readonly number[]): number {
	for (let i = 0; i < breaks.length; i++) if (value <= breaks[i]) return i;
	return breaks.length;
}

/** Colours for `n` classes, spread across the palette so fewer classes still run light to dark. */
export function paletteFor(n: number, palette: readonly string[] = SEQUENTIAL_PALETTE): string[] {
	if (n <= 0) return [];
	if (n === 1) return [palette[Math.floor((palette.length - 1) / 2)]];
	return Array.from({ length: n }, (_, i) => palette[Math.round((i * (palette.length - 1)) / (n - 1))]);
}

/** Classify every area into quantile classes and colour it. */
export function buildClasses(
	rows: readonly { code: string; value: number | null }[],
	k = 5,
	palette: readonly string[] = SEQUENTIAL_PALETTE
): Classification {
	const values = rows.map((r) => r.value).filter(isValue);
	const breaks = quantileBreaks(values, k);
	const colors = paletteFor(values.length ? breaks.length + 1 : 0, palette);
	const bins: ClassBin[] = colors.map((color, index) => ({ index, min: Infinity, max: -Infinity, color, count: 0 }));
	const colorByCode: Record<string, string> = {};
	const classByCode: Record<string, number | null> = {};
	let noDataCount = 0;

	for (const row of rows) {
		if (!isValue(row.value)) {
			colorByCode[row.code] = NO_DATA_COLOR;
			classByCode[row.code] = null;
			noDataCount++;
			continue;
		}
		const c = classify(row.value, breaks);
		const bin = bins[c];
		bin.count++;
		if (row.value < bin.min) bin.min = row.value;
		if (row.value > bin.max) bin.max = row.value;
		colorByCode[row.code] = bin.color;
		classByCode[row.code] = c;
	}

	return { bins, breaks, noDataCount, colorByCode, classByCode };
}
