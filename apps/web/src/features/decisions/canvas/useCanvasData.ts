import { useMemo } from 'react';
import type { AssumptionDto, ScenarioDto, VariableDto } from '@whatif/contracts';
import { useActions, useOutcome } from '../../journal/queries';
import { useAssumptions, useReadiness, useVariables } from '../../inputs/queries';
import { HEADLINE } from '../../playground/model';
import { viewOf, type Scalar } from '../../results/metrics';
import { useResults, useScenarios } from '../../scenarios/queries';

/** One option (or purchase path) as it appears in the active scenario's latest calculation. */
export interface Projection {
  name: string;
  currency: string | null;
  headline: number | null;
  headlineLabel: string;
  higherIsBetter: boolean;
  breakEven: number | null | undefined;
  metrics: Scalar[];
}

export interface VariableRow {
  variable: VariableDto;
  /** The value that applies in the active scenario (its override, else the baseline). */
  assumption: AssumptionDto | undefined;
  overridden: boolean;
}

/** Everything the canvas, the flow stack and the inspector show, read from the same server queries as the editors. */
export function useCanvasData(decisionId: string, scenarioId: string | null) {
  const variables = useVariables(decisionId);
  const base = useAssumptions(decisionId);
  const over = useAssumptions(decisionId, scenarioId);
  const scenarios = useScenarios(decisionId);
  const results = useResults(decisionId, scenarioId);
  const readiness = useReadiness(decisionId);
  const outcome = useOutcome(decisionId);
  const actions = useActions(decisionId);

  const activeScenarios: ScenarioDto[] = useMemo(
    () => scenarios.data?.scenarios.filter((s) => s.status === 'ACTIVE') ?? [],
    [scenarios.data],
  );

  const rows: VariableRow[] = useMemo(() => {
    const vs = variables.data?.variables ?? [];
    const baseRows = base.data?.assumptions ?? [];
    const scenRows = scenarioId ? (over.data?.assumptions ?? []) : [];
    return vs.map((variable) => {
      const forVar = (list: AssumptionDto[]) =>
        list.find((a) => a.variableId === variable.id && a.optionId === null);
      const o = scenarioId ? forVar(scenRows.filter((a) => a.scenarioId === scenarioId)) : undefined;
      return {
        variable,
        assumption: o ?? forVar(baseRows.filter((a) => a.scenarioId === null)),
        overridden: !!o,
      };
    });
  }, [variables.data, base.data, over.data, scenarioId]);

  const projections: Projection[] = useMemo(() => {
    const out: Projection[] = [];
    for (const snap of results.data?.latest?.snapshots ?? []) {
      const view = viewOf(snap);
      const h = HEADLINE[snap.modelId];
      if (!view || !h) continue;
      for (const sc of view.scalars) {
        const num = (key: string) => {
          const v = sc.metrics.find((m) => m.key === key)?.value;
          return v === undefined || v === null || !Number.isFinite(Number(v)) ? null : Number(v);
        };
        const be = sc.metrics.find((m) => m.key === 'breakEvenMonth');
        out.push({
          name: sc.item,
          currency: view.currency,
          headline: num(h.key),
          headlineLabel: h.label,
          higherIsBetter: h.higherIsBetter,
          breakEven: be ? (be.value === null ? null : Number(be.value)) : undefined,
          metrics: sc.metrics,
        });
      }
    }
    return out;
  }, [results.data]);

  const currency = variables.data?.variables.find((v) => v.currencyCode)?.currencyCode ?? null;
  const loading = variables.isPending || base.isPending || scenarios.isPending || results.isPending;
  return {
    loading,
    variables: variables.data?.variables ?? [],
    rows,
    activeScenarios,
    results: results.data,
    projections,
    readiness: readiness.data,
    outcome: outcome.data?.outcome ?? null,
    actions: actions.data?.actions ?? [],
    currency,
    scenario: activeScenarios.find((s) => s.id === scenarioId) ?? null,
  };
}
export type CanvasData = ReturnType<typeof useCanvasData>;
