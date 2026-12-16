import type { DecisionDto, DecisionSummaryDto, Page } from '@whatif/contracts';
import type {
  CreateDecisionInput,
  CreateFactorInput,
  CreateOptionInput,
  UpdateDecisionInput,
  UpdateFactorInput,
  UpdateOptionInput,
} from '@whatif/validation';
import { apiRequest } from '@/lib/api';

export type DecisionView = 'active' | 'archived' | 'deleted';
const d = (id: string) => `/decisions/${id}`;

export const decisionsApi = {
  list: (view: DecisionView, cursor?: string, signal?: AbortSignal) =>
    apiRequest<Page<DecisionSummaryDto>>(
      'GET',
      `/decisions?view=${view}&limit=20${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`,
      undefined,
      signal,
    ),
  get: (id: string, signal?: AbortSignal) => apiRequest<DecisionDto>('GET', d(id), undefined, signal),
  create: (b: CreateDecisionInput) => apiRequest<DecisionDto>('POST', '/decisions', b),
  update: (id: string, b: UpdateDecisionInput) => apiRequest<DecisionDto>('PATCH', d(id), b),
  activate: (id: string) => apiRequest<DecisionDto>('POST', `${d(id)}/activate`),
  archive: (id: string) => apiRequest<DecisionDto>('POST', `${d(id)}/archive`),
  restore: (id: string) => apiRequest<DecisionDto>('POST', `${d(id)}/restore`),
  remove: (id: string) => apiRequest<void>('DELETE', d(id)),
  addOption: (id: string, b: CreateOptionInput) => apiRequest<DecisionDto>('POST', `${d(id)}/options`, b),
  updateOption: (id: string, optionId: string, b: UpdateOptionInput) =>
    apiRequest<DecisionDto>('PATCH', `${d(id)}/options/${optionId}`, b),
  archiveOption: (id: string, optionId: string) =>
    apiRequest<DecisionDto>('DELETE', `${d(id)}/options/${optionId}`),
  reorderOptions: (id: string, ids: string[]) =>
    apiRequest<DecisionDto>('POST', `${d(id)}/options/reorder`, { ids }),
  addFactor: (id: string, b: CreateFactorInput) => apiRequest<DecisionDto>('POST', `${d(id)}/factors`, b),
  updateFactor: (id: string, factorId: string, b: UpdateFactorInput) =>
    apiRequest<DecisionDto>('PATCH', `${d(id)}/factors/${factorId}`, b),
  removeFactor: (id: string, factorId: string) =>
    apiRequest<DecisionDto>('DELETE', `${d(id)}/factors/${factorId}`),
  reorderFactors: (id: string, ids: string[]) =>
    apiRequest<DecisionDto>('POST', `${d(id)}/factors/reorder`, { ids }),
};
