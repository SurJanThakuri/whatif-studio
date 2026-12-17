import type { SensitivityKind } from './sensitivity';
import type { SnapshotWarning } from './snapshots';

export interface PlaygroundParameterDto {
  /** Engine input field (what a change refers to). */
  field: string;
  label: string;
  kind: SensitivityKind;
  /** The template variable that holds this value, so a kept what-if can be saved as scenario overrides. */
  variableKey: string | null;
  /** Null for whole-decision models. */
  optionId: string | null;
  optionName: string | null;
  baseValue: string;
}

export interface PlaygroundOptionDto {
  optionId: string | null;
  optionName: string | null;
  modelId: string;
  currency: string | null;
  /** Model-specific result; read it with the same code as stored snapshots. Null when `problem` is set. */
  result: unknown;
  warnings: SnapshotWarning[];
  /** Why the changed values could not be calculated (for example a negative amount). */
  problem: string | null;
}

/** A throwaway calculation: never stored, never a snapshot, never a forecast. */
export interface PlaygroundDto {
  scenarioId: string | null;
  currency: string | null;
  parameters: PlaygroundParameterDto[];
  options: PlaygroundOptionDto[];
  note: string;
}
