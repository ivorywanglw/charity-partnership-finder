/**
 * Real metadata behind Ask's indicator filter: the registry entry (label, levels, period) and its
 * source, read with `real/indicators.ts`. The parser itself stays synchronous; this is only used to
 * show where a chosen indicator comes from and at which resolutions it is published.
 */
import { getIndicatorMeta, provenance as indicatorProvenance } from '../../real/indicators.js';
import type { AreaLevel, Provenance } from '../../types.js';

export type IndicatorSummary = {
	id: string;
	label: string;
	/** The resolution the source publishes it at. */
	nativeLevel: AreaLevel;
	/** Every level the data ships at, native first (a borough summary when one exists). */
	levels: AreaLevel[];
	period: string;
	provenance: Provenance;
};

const LEVEL_PLURAL: Record<AreaLevel, string> = {
	lsoa: 'LSOAs (neighbourhoods)',
	msoa: 'MSOAs (neighbourhoods)',
	ward: 'wards',
	borough: 'boroughs'
};

/** Registry entry and source for an indicator id; null when the registry has no such id. */
export async function describeIndicator(
	id: string,
	fetchFn: typeof fetch = fetch
): Promise<IndicatorSummary | null> {
	const [meta, sources] = await Promise.all([getIndicatorMeta(id, fetchFn), indicatorProvenance(fetchFn)]);
	if (!meta) return null;
	const source = sources.find((p) => p.source_id === meta.source_id);
	if (!source) return null;
	return {
		id: meta.id,
		label: meta.label,
		nativeLevel: meta.native_resolution,
		levels: meta.levels.map((l) => l.level),
		period: meta.period_note ?? meta.period,
		provenance: { ...source, evidence_type: meta.evidence_type }
	};
}

/** "Published for LSOAs (neighbourhoods), with a borough summary." */
export function describeLevels(s: Pick<IndicatorSummary, 'nativeLevel' | 'levels'>): string {
	const head = `Published for ${LEVEL_PLURAL[s.nativeLevel]}`;
	if (s.nativeLevel === 'borough') return `${head}.`;
	return s.levels.includes('borough') ? `${head}, with a borough summary.` : `${head}.`;
}
