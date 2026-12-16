import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { AssumptionsResponse, ReadinessDto, VariablesResponse } from '@whatif/contracts';
import { decisionKey, WRITE_KEY } from '../decisions/queries';
import { inputsApi } from './api';

export const variablesKey = (id: string) => [...decisionKey(id), 'variables'] as const;
export const assumptionsKey = (id: string) => [...decisionKey(id), 'assumptions'] as const;
export const readinessKey = (id: string) => [...decisionKey(id), 'readiness'] as const;

export const useTemplates = () =>
  useQuery({
    queryKey: ['templates'],
    queryFn: ({ signal }) => inputsApi.templates(signal),
    staleTime: 60 * 60_000,
  });

export const useVariables = (id: string) =>
  useQuery({ queryKey: variablesKey(id), queryFn: ({ signal }) => inputsApi.variables(id, signal) });
export const useAssumptions = (id: string) =>
  useQuery({ queryKey: assumptionsKey(id), queryFn: ({ signal }) => inputsApi.assumptions(id, signal) });
export const useReadiness = (id: string) =>
  useQuery({ queryKey: readinessKey(id), queryFn: ({ signal }) => inputsApi.readiness(id, signal) });

type VariablesResult = VariablesResponse;
type AssumptionsResult = AssumptionsResponse & { readiness: ReadinessDto };

/**
 * Writes to inputs share the decision write key, so the save indicator stays truthful. Caches are filled only
 * from the server's response, never optimistically.
 */
export function useAssumptionWrite<TVars>(id: string, fn: (vars: TVars) => Promise<AssumptionsResult>) {
  const qc = useQueryClient();
  return useMutation({
    mutationKey: WRITE_KEY,
    mutationFn: fn,
    onSuccess: (res) => {
      qc.setQueryData(assumptionsKey(id), { assumptions: res.assumptions });
      qc.setQueryData(readinessKey(id), res.readiness);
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
