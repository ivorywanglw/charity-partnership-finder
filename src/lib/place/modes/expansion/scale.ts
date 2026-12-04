/** Tiny linear scale and tick helpers for the scatter plot. */

/** Maps a domain onto a range. A zero-width domain maps everything to the range midpoint. */
export function linear(domain: [number, number], range: [number, number]): (v: number) => number {
	const [d0, d1] = domain;
	const [r0, r1] = range;
	if (d1 === d0) return () => (r0 + r1) / 2;
	return (v) => r0 + ((v - d0) / (d1 - d0)) * (r1 - r0);
}

/** A "nice" step (1, 2 or 5 times a power of ten) giving about `count` ticks over a span. */
function niceStep(span: number, count: number): number {
	const raw = span / Math.max(1, count);
	const pow = 10 ** Math.floor(Math.log10(raw));
	const f = raw / pow;
	// Same thresholds as d3: round to the nearest of 1, 2, 5 or 10 on a log scale.
	return (f >= Math.sqrt(50) ? 10 : f >= Math.sqrt(10) ? 5 : f >= Math.sqrt(2) ? 2 : 1) * pow;
}

/** Linear-interpolation quantile of an ascending-sorted array. */
function quantile(sorted: number[], p: number): number {
	const h = (sorted.length - 1) * p;
	const lo = Math.floor(h);
	const hi = Math.ceil(h);
	return sorted[lo] + (sorted[hi] - sorted[lo]) * (h - lo);
}

/**
 * Upper end for a plot axis that keeps one extreme value from squashing the rest (e.g. the City of
 * London, with about 8,600 residents, next to boroughs of 200,000 or more). Returns the largest value
 * within the far-out fence (Q3 + 3 × IQR), or null when no value lies beyond it. Display only: class
 * breaks always use every value.
 */
export function axisCap(values: readonly number[]): number | null {
	const sorted = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
	if (sorted.length < 4) return null;
	const q1 = quantile(sorted, 0.25);
	const q3 = quantile(sorted, 0.75);
	const fence = q3 + 3 * (q3 - q1);
	const within = sorted.filter((v) => v <= fence);
	const top = within.at(-1);
	// A cap of zero (or below) would push every positive value off the plot: show them all instead.
	return within.length < sorted.length && top !== undefined && top > 0 ? top : null;
}

/** Domain widened to nice round ends, plus evenly spaced ticks inside it. */
export function niceDomain(min: number, max: number, count = 4): { domain: [number, number]; ticks: number[] } {
	if (!Number.isFinite(min) || !Number.isFinite(max)) return { domain: [0, 1], ticks: [0, 1] };
	if (max === min) {
		const pad = min === 0 ? 1 : Math.abs(min) * 0.1;
		min -= pad;
		max += pad;
	}
	const step = niceStep(max - min, count);
	const lo = Math.floor(min / step) * step;
	const hi = Math.ceil(max / step) * step;
	const ticks: number[] = [];
	for (let v = lo; v <= hi + step / 2; v += step) ticks.push(Number(v.toPrecision(12)));
	return { domain: [lo, hi], ticks };
}
