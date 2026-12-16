import type {
  AssumptionsResponse,
  AssumptionsWriteResponse,
  ReadinessDto,
  TemplateSummaryDto,
  VariablesResponse,
} from '@whatif/contracts';
import type { AssumptionItemInput, CreateVariableInput, UpdateVariableInput } from '@whatif/validation';
import { apiRequest } from '@/lib/api';

const d = (id: string) => `/decisions/${id}`;
/** The decision itself (baseline) or one of its scenarios. */
const scope = (id: string, scenarioId?: string | null) =>
  scenarioId ? `${d(id)}/scenarios/${scenarioId}` : d(id);

export const inputsApi = {
  templates: (signal?: AbortSignal) =>
    apiRequest<{ templates: TemplateSummaryDto[] }>('GET', '/templates', undefined, signal),
  variables: (id: string, signal?: AbortSignal) =>
    apiRequest<VariablesResponse>('GET', `${d(id)}/variables`, undefined, signal),
  assumptions: (id: string, scenarioId?: string | null, signal?: AbortSignal) =>
    apiRequest<AssumptionsResponse>('GET', `${scope(id, scenarioId)}/assumptions`, undefined, signal),
  readiness: (id: string, scenarioId?: string | null, signal?: AbortSignal) =>
    apiRequest<ReadinessDto>('GET', `${scope(id, scenarioId)}/readiness`, undefined, signal),
  putAssumptions: (id: string, assumptions: AssumptionItemInput[], scenarioId?: string | null) =>
    apiRequest<AssumptionsWriteResponse>('PUT', `${scope(id, scenarioId)}/assumptions`, { assumptions }),
  clearAssumption: (id: string, assumptionId: string, version: number, scenarioId?: string | null) =>
    apiRequest<AssumptionsWriteResponse>(
      'DELETE',
      `${scope(id, scenarioId)}/assumptions/${assumptionId}?version=${version}`,
    ),
  setCurrency: (id: string, currencyCode: string) =>
    apiRequest<VariablesResponse>('POST', `${d(id)}/currency`, { currencyCode }),
  createVariable: (id: string, b: CreateVariableInput) =>
    apiRequest<VariablesResponse>('POST', `${d(id)}/variables`, b),
  updateVariable: (id: string, variableId: string, b: UpdateVariableInput) =>
    apiRequest<VariablesResponse>('PATCH', `${d(id)}/variables/${variableId}`, b),
  archiveVariable: (id: string, variableId: string) =>
    apiRequest<VariablesResponse>('DELETE', `${d(id)}/variables/${variableId}`),
};
