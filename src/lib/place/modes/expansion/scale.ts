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
