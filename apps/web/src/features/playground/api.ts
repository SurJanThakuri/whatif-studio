import type { PlaygroundDto } from '@whatif/contracts';
import type { PlaygroundInput } from '@whatif/validation';
import { apiRequest } from '@/lib/api';

export const playgroundApi = {
  run: (id: string, body: PlaygroundInput, signal?: AbortSignal) =>
    apiRequest<PlaygroundDto>('POST', `/decisions/${id}/playground`, body, signal),
};
