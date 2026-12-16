import type { DecisionCategory } from '../decisions';
import type { VariableDataType } from '../inputs';

export interface TemplateOption {
  name: string;
  description: string;
}

export interface TemplateFactor {
  name: string;
  description: string;
  factorType: 'QUALITATIVE' | 'NUMERIC' | 'BOOLEAN' | 'DATE' | 'TEXT';
  direction: 'HIGHER_IS_BETTER' | 'LOWER_IS_BETTER' | null;
}

export interface TemplateVariable {
  /** Stable key; never renamed within a template id. */
  key: string;
  label: string;
  help: string;
  group: string;
  dataType: VariableDataType;
  unit: string | null;
  required: boolean;
  perOption: boolean;
  /** Decimal strings (or integers as strings) used as inclusive bounds. */
  min?: string;
  max?: string;
  /** Shown when an optional input is missing. */
  missingWarning?: string;
}

/** Cross-field rule evaluated only when both values are present and known. */
export interface TemplateRule {
  id: string;
  /** left <op> right must hold. */
  left: string;
  op: 'lte' | 'gte';
  right: string;
  severity: 'error' | 'warning';
  message: string;
}

export interface TemplateModelBinding {
  /** Model id implemented by the decision engine in M05. */
  modelId: string;
  modelVersion: string;
}

export interface DecisionTemplate {
  id: string;
  version: string;
  category: DecisionCategory;
  title: string;
  description: string;
  defaultOptions: TemplateOption[];
  factors: TemplateFactor[];
  variables: TemplateVariable[];
  rules: TemplateRule[];
  modelBindings: TemplateModelBinding[];
  /** Short guidance shown before the inputs. */
  guidance: string[];
}

export interface TemplateSummaryDto {
  id: string;
  version: string;
  category: DecisionCategory;
  title: string;
  description: string;
  defaultOptionNames: string[];
  variableCount: number;
  requiredVariableCount: number;
}
