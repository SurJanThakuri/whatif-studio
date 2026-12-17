import type { AssumptionStatus } from '@whatif/contracts';

export interface AssumptionRow {
  variableId: string;
  optionId: string | null;
  scenarioId: string | null;
  status: AssumptionStatus;
  value: string | number | boolean | null;
  sourceDescription?: string | null;
  notes?: string | null;
}

export const assumptionKey = (variableId: string, optionId: string | null) =>
  `${variableId}:${optionId ?? ''}`;

/**
 * Baseline and scenario-aware resolution. The decision baseline (scenarioId = null) supplies every value; a row
 * belonging to the requested scenario overrides the baseline for the same variable/option, including an explicit
 * UNKNOWN (an override to "unknown" must not silently fall back to the baseline number). Rows of other scenarios
 * are ignored, so scenarios stay isolated.
 */
export function resolveAssumptions(
  rows: readonly AssumptionRow[],
  scenarioId: string | null = null,
): Map<string, AssumptionRow> {
  const out = new Map<string, AssumptionRow>();
  for (const r of rows) if (r.scenarioId === null) out.set(assumptionKey(r.variableId, r.optionId), r);
  if (scenarioId !== null)
    for (const r of rows)
      if (r.scenarioId === scenarioId) out.set(assumptionKey(r.variableId, r.optionId), r);
  return out;
}
