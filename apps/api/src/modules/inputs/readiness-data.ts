import type { DecisionAssumption, DecisionVariable } from '@prisma/client';
import { getTemplateVersion, type ReadinessDto } from '@whatif/contracts';
import { computeReadiness } from './readiness';
import { resolveAssumptions, type AssumptionRow } from './resolve';

export interface ReadinessDecisionData {
  category: string;
  templateId: string | null;
  templateVersion: string | null;
  options: ReadonlyArray<{ id: string; name: string }>;
  factorCount: number;
}

export const toAssumptionRows = (rows: readonly DecisionAssumption[]): AssumptionRow[] =>
  rows.map((r) => ({
    variableId: r.variableId,
    optionId: r.optionId,
    scenarioId: r.scenarioId,
    status: r.status,
    value: (r.valueJson as string | number | boolean | null) ?? null,
    sourceDescription: r.sourceDescription,
    notes: r.notes,
  }));

/**
 * Readiness from already-loaded rows, so callers that need a consistent view (simulation, inside one
 * transaction) and the plain readiness endpoint share exactly the same rules.
 */
export function readinessFromData(
  d: ReadinessDecisionData,
  variables: readonly DecisionVariable[],
  rows: readonly DecisionAssumption[],
  scenarioId: string | null = null,
): ReadinessDto {
  // Rules come from the version pinned to this decision, never from a newer one.
  const template =
    d.templateId && d.templateVersion ? getTemplateVersion(d.templateId, d.templateVersion) : undefined;
  return computeReadiness({
    variables: variables.map((v) => ({
      id: v.id,
      key: v.key,
      label: v.label,
      required: v.required,
      perOption: v.perOption,
      currencyCode: v.currencyCode,
      missingWarning: v.missingWarning,
      dataType: v.dataType,
      minValue: v.minValue,
      maxValue: v.maxValue,
    })),
    options: d.options,
    factorCount: d.factorCount,
    rules: template?.rules ?? [],
    resolved: resolveAssumptions(toAssumptionRows(rows), scenarioId),
    requiresFactors: d.category === 'CUSTOM',
  });
}
