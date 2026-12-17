import type {
  ActionDto,
  ActionsResponse,
  OutcomeResponse,
  ReviewDto,
  ReviewsResponse,
} from '@whatif/contracts';
import type {
  CreateActionInput,
  CreateReviewInput,
  PutOutcomeInput,
  UpdateActionInput,
} from '@whatif/validation';
import { apiRequest } from '@/lib/api';

const d = (id: string) => `/decisions/${id}`;

export const journalApi = {
  outcome: (id: string, signal?: AbortSignal) =>
    apiRequest<OutcomeResponse>('GET', `${d(id)}/outcome`, undefined, signal),
  putOutcome: (id: string, b: PutOutcomeInput) => apiRequest<OutcomeResponse>('PUT', `${d(id)}/outcome`, b),
  reopen: (id: string) => apiRequest<OutcomeResponse>('POST', `${d(id)}/reopen`, {}),
  actions: (id: string, signal?: AbortSignal) =>
    apiRequest<ActionsResponse>('GET', `${d(id)}/actions`, undefined, signal),
  createAction: (id: string, b: CreateActionInput) => apiRequest<ActionDto>('POST', `${d(id)}/actions`, b),
  updateAction: (id: string, actionId: string, b: UpdateActionInput) =>
    apiRequest<ActionDto>('PATCH', `${d(id)}/actions/${actionId}`, b),
  deleteAction: (id: string, actionId: string, version: number) =>
    apiRequest<void>('DELETE', `${d(id)}/actions/${actionId}?version=${version}`),
  reviews: (id: string, signal?: AbortSignal) =>
    apiRequest<ReviewsResponse>('GET', `${d(id)}/reviews`, undefined, signal),
  createReview: (id: string, b: CreateReviewInput) => apiRequest<ReviewDto>('POST', `${d(id)}/reviews`, b),
};
