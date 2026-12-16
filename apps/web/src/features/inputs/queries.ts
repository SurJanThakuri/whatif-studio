import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { AssumptionsResponse, ReadinessDto, VariablesResponse } from '@whatif/contracts';
import { decisionKey, WRITE_KEY } from '../decisions/queries';
import { inputsApi } from './api';

export const variablesKey = (id: string) => [...decisionKey(id), 'variables'] as const;
/** The scenario key extends the baseline key, so invalidating the baseline key reaches every scenario too. */
export const assumptionsKey = (id: string, scenarioId?: string | null) =>
  scenarioId
    ? ([...decisionKey(id), 'assumptions', scenarioId] as const)
    : ([...decisionKey(id), 'assumptions'] as const);
export const readinessKey = (id: string, scenarioId?: string | null) =>
  scenarioId
    ? ([...decisionKey(id), 'readiness', scenarioId] as const)
    : ([...decisionKey(id), 'readiness'] as const);
export const scenariosKey = (id: string) => [...decisionKey(id), 'scenarios'] as const;
export const resultsKey = (id: string, scenarioId?: string | null) =>
  scenarioId
    ? ([...decisionKey(id), 'results', scenarioId] as const)
    : ([...decisionKey(id), 'results'] as const);

export const useTemplates = () =>
  useQuery({
    queryKey: ['templates'],
    queryFn: ({ signal }) => inputsApi.templates(signal),
    staleTime: 60 * 60_000,
  });

export const useVariables = (id: string) =>
  useQuery({ queryKey: variablesKey(id), queryFn: ({ signal }) => inputsApi.variables(id, signal) });
export const useAssumptions = (id: string, scenarioId?: string | null) =>
  useQuery({
    queryKey: assumptionsKey(id, scenarioId),
    queryFn: ({ signal }) => inputsApi.assumptions(id, scenarioId, signal),
  });
export const useReadiness = (id: string, scenarioId?: string | null) =>
  useQuery({
    queryKey: readinessKey(id, scenarioId),
    queryFn: ({ signal }) => inputsApi.readiness(id, scenarioId, signal),
  });

type VariablesResult = VariablesResponse;
type AssumptionsResult = AssumptionsResponse & { readiness: ReadinessDto };

/**
 * Writes to inputs share the decision write key, so the save indicator stays truthful. Caches are filled only
 * from the server's response, never optimistically.
 */
export function useAssumptionWrite<TVars>(
  id: string,
  fn: (vars: TVars) => Promise<AssumptionsResult>,
  scenarioId?: string | null,
) {
  const qc = useQueryClient();
  return useMutation({
    mutationKey: WRITE_KEY,
    mutationFn: fn,
    onSuccess: (res) => {
      qc.setQueryData(assumptionsKey(id, scenarioId), { assumptions: res.assumptions });
      qc.setQueryData(readinessKey(id, scenarioId), res.readiness);
      if (!scenarioId) {
        // a baseline edit changes every value a scenario inherits
        const depth = assumptionsKey(id).length;
        void qc.invalidateQueries({
          predicate: (query) =>
            query.queryKey.length > depth &&
            query.queryKey[0] === 'decision' &&
            query.queryKey[1] === id &&
            (query.queryKey[2] === 'assumptions' || query.queryKey[2] === 'readiness'),
        });
      }
      // out-of-date labels and override counts depend on the inputs
      void qc.invalidateQueries({ queryKey: [...decisionKey(id), 'results'] });
      void qc.invalidateQueries({ queryKey: scenariosKey(id) });
      void qc.invalidateQueries({ queryKey: ['decisions'] });
    },
  });
}

export function useVariableWrite<TVars>(id: string, fn: (vars: TVars) => Promise<VariablesResult>) {
  const qc = useQueryClient();
  return useMutation({
    mutationKey: WRITE_KEY,
    mutationFn: fn,
    onSuccess: (res) => {
      qc.setQueryData(variablesKey(id), res);
      void qc.invalidateQueries({ queryKey: readinessKey(id) });
      void qc.invalidateQueries({ queryKey: assumptionsKey(id) });
      void qc.invalidateQueries({ queryKey: ['decisions'] });
    },
  });
}
