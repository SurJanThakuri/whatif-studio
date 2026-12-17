import type { ReadinessDto } from './inputs';

export interface SnapshotWarning {
  code: string;
  message: string;
  field?: string;
  severity: 'INFO' | 'WARNING' | 'BLOCKING';
}

export interface SnapshotSummaryDto {
  id: string;
  runId: string;
  /** The scenario this was calculated for; null for the baseline. */
  scenarioId: string | null;
  /** The scenario's name when the calculation ran (null for the baseline). */
  scenarioName: string | null;
  /** Null for models that calculate the whole decision at once (purchase). */
  optionId: string | null;
  /** The option's name when the calculation ran. */
  optionName: string | null;
  modelId: string;
  modelVersion: string;
  engineVersion: string;
  templateId: string | null;
  templateVersion: string | null;
  currency: string | null;
  inputHash: string;
  status: 'SUCCEEDED' | 'FAILED';
  warningCount: number;
  calculatedAt: string;
}

/** Where one calculation input came from, as it was when the calculation ran. */
export interface ProvenanceItem {
  /** Engine input field. */
  field: string;
  variableKey: string;
  variableLabel: string;
  optionName: string | null;
  status: 'CONFIRMED' | 'ESTIMATE' | 'ASSUMPTION' | 'UNKNOWN';
  sourceDescription: string | null;
  notes: string | null;
  /** True when a scenario overrode the baseline value. */
  fromScenario: boolean;
}

export interface SnapshotExplanation {
  formulas: string[];
  assumptions: string[];
  limitations: string[];
}

/** Full immutable record of one calculation: the exact validated input, the output and how it was produced. */
export interface SnapshotDto extends SnapshotSummaryDto {
  input: unknown;
  /** Model-specific result structure; see the decision engine's result types. */
  result: unknown;
  warnings: SnapshotWarning[];
  explanation: SnapshotExplanation;
  units: Record<string, string>;
  /** Source of each input as recorded at calculation time (empty for calculations made before M08). */
  provenance: ProvenanceItem[];
}

export interface SimulationRunDto {
  runId: string;
  snapshots: SnapshotDto[];
}

export interface SnapshotListDto {
  snapshots: SnapshotSummaryDto[];
}

export type { ReadinessDto };
