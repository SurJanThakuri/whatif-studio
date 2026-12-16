/** Generic contract shared by every model. The engine has no framework, I/O or global-state dependencies. */

export interface CalculationWarning {
  code: string;
  message: string;
  field?: string;
  severity: 'INFO' | 'WARNING' | 'BLOCKING';
}

export interface ModelExplanation {
  /** One line per formula or rule, in plain language. */
  formulas: string[];
  /** Conventions and assumptions the result depends on. */
  assumptions: string[];
  /** What the model deliberately does not do. */
  limitations: string[];
}

export interface ModelOutput<TResult> {
  result: TResult;
  warnings: CalculationWarning[];
  /** Units of the result (e.g. { money: 'USD', period: 'month' }). */
  units: Record<string, string>;
  currency?: string;
}

export interface ScenarioModel<TInput, TResult> {
  readonly id: string;
  readonly version: string;
  /** Parses unknown input into a normalised, validated input. Throws {@link InvalidInputError}. */
  validate(input: unknown): TInput;
  /** Pure and deterministic: the same validated input always yields the same output. */
  calculate(input: TInput): ModelOutput<TResult>;
  explain(): ModelExplanation;
}

export interface CalculationMetadata {
  modelId: string;
  modelVersion: string;
  engineVersion: string;
  currency?: string;
  units: Record<string, string>;
  calculatedAt: string;
}

export interface CalculationEnvelope<TResult> {
  inputHash: string;
  /** The validated, normalised input that was hashed and calculated. */
  input: unknown;
  metadata: CalculationMetadata;
  result: TResult;
  warnings: CalculationWarning[];
  explanation: ModelExplanation;
}

export interface InputIssue {
  path: string;
  message: string;
}

export class InvalidInputError extends Error {
  readonly code = 'INVALID_INPUT';
  constructor(readonly issues: InputIssue[]) {
    super(`Invalid model input: ${issues.map((i) => `${i.path || '(root)'}: ${i.message}`).join('; ')}`);
  }
}

export class UnsupportedModelError extends Error {
  readonly code = 'UNSUPPORTED_MODEL';
  constructor(modelId: string, modelVersion: string) {
    super(`Unsupported model ${modelId}@${modelVersion}`);
  }
}
