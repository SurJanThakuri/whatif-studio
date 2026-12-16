import {
  useInfiniteQuery,
  useMutation,
  useMutationState,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import type { DecisionDto } from '@whatif/contracts';
import { decisionsApi, type DecisionView } from './api';

export const decisionKey = (id: string) => ['decision', id] as const;
export const listKey = (view: DecisionView) => ['decisions', view] as const;
export const WRITE_KEY = ['decision-write'] as const;

export function useDecisionList(view: DecisionView) {
  return useInfiniteQuery({
    queryKey: listKey(view),
    queryFn: ({ pageParam, signal }) => decisionsApi.list(view, pageParam, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

export function useDecision(id: string) {
  return useQuery({ queryKey: decisionKey(id), queryFn: ({ signal }) => decisionsApi.get(id, signal) });
}

/**
 * Every write to a decision goes through here. The cache is only updated from the server's response, so the UI
 * never shows a change as saved before the server confirmed it.
 */
export function useDecisionWrite<TVars>(id: string, fn: (vars: TVars) => Promise<DecisionDto>) {
  const qc = useQueryClient();
  return useMutation({
    mutationKey: WRITE_KEY,
    mutationFn: fn,
    onSuccess: (dto) => {
      qc.setQueryData(decisionKey(id), dto);
      // Options and factors feed readiness, so it must be re-read after any decision change.
      void qc.invalidateQueries({ queryKey: [...decisionKey(id), 'readiness'] });
      void qc.invalidateQueries({ queryKey: ['decisions'] });
    },
  });
}

export type SaveStatus =
  { state: 'idle' } | { state: 'saving' } | { state: 'saved'; at: number } | { state: 'failed' };

/** Truthful save indicator derived from the latest decision write. */
export function useSaveStatus(): SaveStatus {
  const writes = useMutationState({
    filters: { mutationKey: WRITE_KEY },
    select: (m) => ({ status: m.state.status, at: m.state.submittedAt }),
  });
  const latest = [...writes].sort((a, b) => b.at - a.at)[0];
  if (!latest) return { state: 'idle' };
  if (latest.status === 'pending') return { state: 'saving' };
  if (latest.status === 'error') return { state: 'failed' };
  return { state: 'saved', at: latest.at };
}
