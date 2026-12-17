export type SensitivityKind = 'money' | 'percent';

export interface SensitivityParameterDto {
  field: string;
  label: string;
  kind: SensitivityKind;
  baseValue: string;
}
export interface SensitivityMetricDto {
  key: string;
  label: string;
}
export interface SensitivityTargetDto {
  /** The option this calculation belongs to; null for whole-decision models (purchase). */
  optionId: string | null;
  optionName: string | null;
  parameters: SensitivityParameterDto[];
  metrics: SensitivityMetricDto[];
}
export interface SensitivityOptionsDto {
  scenarioId: string | null;
  currency: string | null;
  targets: SensitivityTargetDto[];
}

export interface SensitivityPointDto {
  value: string;
  metric: string | null;
  problem?: string;
}
export interface SweepResultDto {
  field: string;
  label: string;
  kind: SensitivityKind;
  metricKey: string;
  baseValue: string;
  baseMetric: string | null;
  points: SensitivityPointDto[];
  impact: { min: string; max: string; range: string } | null;
  heldConstant: Array<{ field: string; label: string; value: string }>;
}
export interface RankRowDto {
  field: string;
  label: string;
  kind: SensitivityKind;
  baseValue: string;
  low: SensitivityPointDto;
  high: SensitivityPointDto;
  range: string | null;
  highImpact: boolean;
}
export interface RankResultDto {
  metricKey: string;
  changePercent: number;
  baseMetric: string | null;
  rows: RankRowDto[];
  skippedZero: string[];
  method: string;
}

/** Sensitivity is never stored and never a forecast: it shows how a result responds to a changed assumption. */
export interface SensitivityResponseDto {
  mode: 'rank' | 'sweep';
  scenarioId: string | null;
  optionId: string | null;
  optionName: string | null;
  currency: string | null;
  rank?: RankResultDto;
  sweep?: SweepResultDto;
  /** Always present: plain statement of what this is. */
  note: string;
}
