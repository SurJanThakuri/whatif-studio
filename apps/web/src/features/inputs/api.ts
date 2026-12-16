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

export const inputsApi = {
  templates: (signal?: AbortSignal) =>
    apiRequest<{ templates: TemplateSummaryDto[] }>('GET', '/templates', undefined, signal),
  variables: (id: string, signal?: AbortSignal) =>
    apiRequest<VariablesResponse>('GET', `${d(id)}/variables`, undefined, signal),
  assumptions: (id: string, signal?: AbortSignal) =>
    apiRequest<AssumptionsResponse>('GET', `${d(id)}/assumptions`, undefined, signal),
  readiness: (id: string, signal?: AbortSignal) =>
    apiRequest<ReadinessDto>('GET', `${d(id)}/readiness`, undefined, signal),
  putAssumptions: (id: string, assumptions: AssumptionItemInput[]) =>
    apiRequest<AssumptionsWriteResponse>('PUT', `${d(id)}/assumptions`, { assumptions }),
  clearAssumption: (id: string, assumptionId: string, version: number) =>
    apiRequest<AssumptionsWriteResponse>('DELETE', `${d(id)}/assumptions/${assumptionId}?version=${version}`),
  setCurrency: (id: string, currencyCode: string) =>
    apiRequest<VariablesResponse>('POST', `${d(id)}/currency`, { currencyCode }),
  createVariable: (id: string, b: CreateVariableInput) =>
    apiRequest<VariablesResponse>('POST', `${d(id)}/variables`, b),
  updateVariable: (id: string, variableId: string, b: UpdateVariableInput) =>
    apiRequest<VariablesResponse>('PATCH', `${d(id)}/variables/${variableId}`, b),
  archiveVariable: (id: string, variableId: string) =>
    apiRequest<VariablesResponse>('DELETE', `${d(id)}/variables/${variableId}`),
};
