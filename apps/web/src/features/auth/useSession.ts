import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { UserDto } from '@whatif/contracts';
import { authApi } from './api';

export const SESSION_KEY = ['session'] as const;

export function useSession() {
  return useQuery({
    queryKey: SESSION_KEY,
    queryFn: ({ signal }) => authApi.me(signal),
    staleTime: 60_000,
    retry: false,
  });
}

export function useSessionActions() {
  const qc = useQueryClient();
  return {
    setUser: (user: UserDto) => qc.setQueryData(SESSION_KEY, user),
    /** Drops every cached server value so nothing from the previous account can be shown. */
    clear: () => {
      qc.setQueryData(SESSION_KEY, null);
      qc.removeQueries({ predicate: (q) => q.queryKey[0] !== 'session' });
    },
  };
}
