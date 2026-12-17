import type {
  AiStatusDto,
  ExplanationDraft,
  ReviewQuestionsDraft,
  StructuredDecisionDraft,
  VariableSuggestionsDraft,
} from '@whatif/contracts';
import { apiRequest } from '@/lib/api';

export const aiApi = {
  status: (signal?: AbortSignal) => apiRequest<AiStatusDto>('GET', '/ai/status', undefined, signal),
  structure: (text: string) =>
    apiRequest<StructuredDecisionDraft>('POST', '/ai/structure-decision', { text }),
  variables: (decisionId: string) =>
    apiRequest<VariableSuggestionsDraft>('POST', '/ai/suggest-variables', { decisionId }),
  reviewQuestions: (decisionId: string) =>
    apiRequest<ReviewQuestionsDraft>('POST', '/ai/suggest-review-questions', { decisionId }),
  explain: (decisionId: string, snapshotId: string) =>
    apiRequest<ExplanationDraft>('POST', '/ai/explain-snapshot', { decisionId, snapshotId }),
};
