import { useQuery } from '@tanstack/react-query';
import { aiApi } from './api';

export const AI_STATUS_KEY = ['ai', 'status'] as const;

/** AI is offered only when the server has it on AND this user opted in. Everything else works without it. */
export function useAiStatus() {
  const q = useQuery({
    queryKey: AI_STATUS_KEY,
    queryFn: ({ signal }) => aiApi.status(signal),
    staleTime: 30_000,
    retry: false,
  });
  return {
    status: q.data,
    /** True only when the helpers can be used right now. */
    available: !!q.data && q.data.enabled && q.data.consented && (q.data.remainingToday ?? 0) > 0,
  };
}
