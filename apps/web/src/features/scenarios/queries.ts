import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ScenarioResponse } from '@whatif/contracts';
import { decisionKey, WRITE_KEY } from '../decisions/queries';
import { resultsKey, scenariosKey } from '../inputs/queries';
import { scenariosApi } from './api';

export { resultsKey, scenariosKey };

export const useScenarios = (id: string) =>
  useQuery({ queryKey: scenariosKey(id), queryFn: ({ signal }) => scenariosApi.list(id, signal) });

export const useResults = (id: string, scenarioId: string | null) =>
  useQuery({
    queryKey: resultsKey(id, scenarioId),
    queryFn: ({ signal }) => scenariosApi.results(id, scenarioId, signal),
  });

/** Scenario writes share the decision write key so the save indicator stays truthful; caches fill from the server. */
export function useScenarioWrite<TVars, TRes = ScenarioResponse>(
  id: string,
  fn: (vars: TVars) => Promise<TRes>,
) {
  const qc = useQueryClient();
  return useMutation({
    mutationKey: WRITE_KEY,
    mutationFn: fn,
    onSuccess: () => {
      // list, values, readiness and results of every scenario may have changed
      void qc.invalidateQueries({ queryKey: decisionKey(id) });
      void qc.invalidateQueries({ queryKey: ['decisions'] });
    },
  });
}

export function useCalculate(id: string, scenarioId: string | null) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => scenariosApi.simulate(id, scenarioId),
    onSuccess: () => void qc.invalidateQueries({ queryKey: resultsKey(id, scenarioId) }),
  });
}
