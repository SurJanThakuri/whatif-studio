import type { AssumptionStatus, AssumptionValue } from './inputs';
import type { SnapshotDto } from './snapshots';

export type ScenarioStatus = 'ACTIVE' | 'ARCHIVED';

export interface ScenarioDto {
  id: string;
  name: string;
  description: string;
  status: ScenarioStatus;
  /** Set when this scenario started as a copy of another. Informational only: scenarios never inherit from each other. */
  copiedFromScenarioId: string | null;
  /** How many values this scenario overrides; everything else comes from the baseline. */
  overrideCount: number;
  version: number;
  createdAt: string;
  updatedAt: string;
  archivedAt: string | null;
}

export interface ScenarioListDto {
  scenarios: ScenarioDto[];
}

export interface ScenarioResponse {
  scenario: ScenarioDto;
}

/** One override that a reset would replace (or did replace). */
export interface ResetItemDto {
  variableId: string;
  variableLabel: string;
  optionId: string | null;
  optionName: string | null;
  status: AssumptionStatus;
  value: AssumptionValue | null;
}

export type ResetSource = { type: 'BASELINE' } | { type: 'SCENARIO'; scenarioId: string };

export interface ResetResultDto {
  /** True when nothing was changed: this only lists what a real reset would replace. */
  dryRun: boolean;
  /** The overrides that are (or would be) thrown away. */
  replaced: ResetItemDto[];
  /** How many overrides the scenario has (or would have) afterwards. */
  overridesAfter: number;
  scenario: ScenarioDto;
}

export type StaleReason = 'INPUTS_CHANGED' | 'INPUTS_INCOMPLETE' | 'MODEL_CHANGED';

/** Whether the latest stored calculation still matches the current inputs. */
export interface ResultsStateDto {
  scenarioId: string | null;
  scenarioName: string | null;
  /** Latest successful run (kept visible even when it is out of date). Null when never calculated. */
  latest: { runId: string; calculatedAt: string; snapshots: SnapshotDto[] } | null;
  stale: boolean;
  staleReason: StaleReason | null;
}

export const SCENARIO_LIMITS = { maxActive: 20, nameMax: 80, descriptionMax: 500 } as const;
