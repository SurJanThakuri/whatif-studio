import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { decisionKey, WRITE_KEY } from '../decisions/queries';
import { journalApi } from './api';

export const outcomeKey = (id: string) => [...decisionKey(id), 'outcome'] as const;
export const actionsKey = (id: string) => [...decisionKey(id), 'actions'] as const;
export const reviewsKey = (id: string) => [...decisionKey(id), 'reviews'] as const;

export const useOutcome = (id: string) =>
  useQuery({ queryKey: outcomeKey(id), queryFn: ({ signal }) => journalApi.outcome(id, signal) });
export const useActions = (id: string) =>
  useQuery({ queryKey: actionsKey(id), queryFn: ({ signal }) => journalApi.actions(id, signal) });
export const useReviews = (id: string) =>
  useQuery({ queryKey: reviewsKey(id), queryFn: ({ signal }) => journalApi.reviews(id, signal) });

/** Journal writes share the decision write key (truthful save indicator); caches refill from the server. */
export function useJournalWrite<TVars, TRes>(id: string, fn: (v: TVars) => Promise<TRes>) {
  const qc = useQueryClient();
  return useMutation({
    mutationKey: WRITE_KEY,
    mutationFn: fn,
    onSuccess: () => {
      // the decision's status and selected option may have changed too
      void qc.invalidateQueries({ queryKey: decisionKey(id) });
      void qc.invalidateQueries({ queryKey: ['decisions'] });
    },
  });
}
