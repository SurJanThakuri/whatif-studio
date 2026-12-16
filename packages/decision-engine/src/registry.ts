import { type CalculationEnvelope, UnsupportedModelError, type ScenarioModel } from './contract';
import { hashInput } from './hash';
import { careerModel } from './models/career';
import { educationModel } from './models/education';
import { purchaseModel } from './models/purchase';

export const ENGINE_VERSION = '1.0.0';

type AnyModel = ScenarioModel<unknown, unknown>;
const MODELS: readonly AnyModel[] = [careerModel, educationModel, purchaseModel] as unknown as AnyModel[];

export const listModels = () => MODELS.map((m) => ({ id: m.id, version: m.version }));

/** Resolves a model by exact id and version; there is no "latest" fallback. */
export function getModel(modelId: string, modelVersion: string): AnyModel {
  const m = MODELS.find((x) => x.id === modelId && x.version === modelVersion);
  if (!m) throw new UnsupportedModelError(modelId, modelVersion);
  return m;
}

export interface RunRequest {
  modelId: string;
  modelVersion: string;
  input: unknown;
  /** Supplied by the caller so the engine never reads the clock (ISO 8601). */
  calculatedAt: string;
}

/**
 * Pipeline: resolve model → validate (rejects unknown fields) → calculate → hash the validated input.
 * Pure: identical validated input + model version gives identical `result`, `warnings` and `inputHash`.
 */
export function runModel(req: RunRequest): CalculationEnvelope<unknown> {
  const model = getModel(req.modelId, req.modelVersion);
  const validated = model.validate(req.input);
  const out = model.calculate(validated);
  return {
    inputHash: hashInput(validated),
    input: validated,
    metadata: {
      modelId: model.id,
      modelVersion: model.version,
      engineVersion: ENGINE_VERSION,
      currency: out.currency,
      units: out.units,
      calculatedAt: req.calculatedAt,
    },
    result: out.result,
    warnings: out.warnings,
    explanation: model.explain(),
  };
}
