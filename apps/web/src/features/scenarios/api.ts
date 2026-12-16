import type {
  ResetResultDto,
  ResetSource,
  ResultsStateDto,
  ScenarioListDto,
  ScenarioResponse,
  SimulationRunDto,
} from '@whatif/contracts';
import { apiRequest } from '@/lib/api';

const s = (id: string, scenarioId?: string) =>
  `/decisions/${id}/scenarios${scenarioId ? `/${scenarioId}` : ''}`;

export const scenariosApi = {
  list: (id: string, signal?: AbortSignal) => apiRequest<ScenarioListDto>('GET', s(id), undefined, signal),
  create: (id: string, b: { name: string; description?: string }) =>
    apiRequest<ScenarioResponse>('POST', s(id), b),
  rename: (id: string, sid: string, b: { version: number; name?: string; description?: string }) =>
    apiRequest<ScenarioResponse>('PATCH', s(id, sid), b),
  duplicate: (id: string, sid: string, b: { name?: string } = {}) =>
    apiRequest<ScenarioResponse>('POST', `${s(id, sid)}/duplicate`, b),
  archive: (id: string, sid: string, version: number) =>
    apiRequest<ScenarioResponse>('POST', `${s(id, sid)}/archive`, { version }),
  restore: (id: string, sid: string, version: number) =>
    apiRequest<ScenarioResponse>('POST', `${s(id, sid)}/restore`, { version }),
  remove: (id: string, sid: string, version: number) =>
    apiRequest<void>('DELETE', `${s(id, sid)}?version=${version}`),
  reset: (id: string, sid: string, b: { version: number; source: ResetSource; dryRun?: boolean }) =>
    apiRequest<ResetResultDto>('POST', `${s(id, sid)}/reset`, b),
  results: (id: string, sid?: string | null, signal?: AbortSignal) =>
    apiRequest<ResultsStateDto>(
      'GET',
      sid ? `${s(id, sid)}/results` : `/decisions/${id}/results`,
      undefined,
      signal,
    ),
  simulate: (id: string, sid?: string | null) =>
    apiRequest<SimulationRunDto>(
      'POST',
      sid ? `${s(id, sid)}/simulations` : `/decisions/${id}/simulations`,
      {},
    ),
};
