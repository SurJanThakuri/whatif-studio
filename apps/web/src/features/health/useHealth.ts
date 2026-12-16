import { useQuery } from '@tanstack/react-query';
import type { HealthResponse } from '@whatif/contracts';
import { apiGet } from '@/lib/api';

export function useHealth() {
  return useQuery({
    queryKey: ['health'],
    queryFn: ({ signal }) => apiGet<HealthResponse>('/health', signal),
    refetchInterval: 15_000,
  });
}
