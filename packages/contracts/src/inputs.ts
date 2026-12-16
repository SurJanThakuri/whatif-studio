export type VariableDataType = 'MONEY' | 'DECIMAL' | 'INTEGER' | 'PERCENT' | 'BOOLEAN' | 'DATE' | 'TEXT';
export type VariableSourceKind = 'USER' | 'AI_SUGGESTED' | 'TEMPLATE_DEFAULT';
/**
 * Provenance of an input value. UNKNOWN means "I don't know yet" and carries NO value; it is never zero.
 */
export type AssumptionStatus = 'CONFIRMED' | 'ESTIMATE' | 'ASSUMPTION' | 'UNKNOWN';

/**
 * Value conventions (decision-safe, no binary floating point):
 * - MONEY, DECIMAL, PERCENT: decimal string, e.g. "1234.50". MONEY ≤ 2 decimals, others ≤ 4.
 *   PERCENT is expressed in percent units ("3.5" = 3.5%).
 * - INTEGER: JSON number (safe integer). BOOLEAN: true/false. DATE: "YYYY-MM-DD". TEXT: string.
 */
export type AssumptionValue = string | number | boolean;

export interface VariableDto {
  id: string;
  key: string;
  label: string;
  description: string;
  group: string;
  dataType: VariableDataType;
  /** Human unit, e.g. "per month", "months". Null when the type is self-explanatory. */
  unit: string | null;
  currencyCode: string | null;
  required: boolean;
  /** When true each active option has its own value (e.g. expected income per option). */
  perOption: boolean;
  minValue: string | null;
  maxValue: string | null;
  sourceKind: VariableSourceKind;
  sortOrder: number;
  version: number;
  /** Warning shown when an optional input is missing (templates only). */
  missingWarning: string | null;
}

export interface AssumptionDto {
  id: string;
  variableId: string;
  /** Null for decision-wide variables. */
  optionId: string | null;
  /** Null = decision baseline. Scenario overrides arrive in M06. */
  scenarioId: string | null;
  status: AssumptionStatus;
  /** Null exactly when status is UNKNOWN. */
  value: AssumptionValue | null;
  sourceDescription: string | null;
  notes: string | null;
  version: number;
  updatedAt: string;
}

export interface ReadinessItem {
  variableId: string;
  key: string;
  label: string;
  optionId: string | null;
  optionName: string | null;
  required: boolean;
}

export interface ReadinessIssue {
  severity: 'error' | 'warning';
  code: string;
  message: string;
  variableKeys: string[];
}

export interface ReadinessDto {
  /** True when every required input is present and known and there are no blocking issues. */
  ready: boolean;
  requiredTotal: number;
  requiredProvided: number;
  /** Required inputs with no value at all. */
  missing: ReadinessItem[];
  /** Inputs explicitly marked unknown (required ones block readiness). */
  unknown: ReadinessItem[];
  issues: ReadinessIssue[];
}

export interface VariablesResponse {
  variables: VariableDto[];
}
export interface AssumptionsResponse {
  assumptions: AssumptionDto[];
}
export interface AssumptionsWriteResponse extends AssumptionsResponse {
  readiness: ReadinessDto;
}
