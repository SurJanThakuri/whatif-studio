/**
 * Decision engine — pure deterministic TypeScript.
 * Must not import NestJS, Prisma, React, browser APIs, network clients or global state.
 */
export { ENGINE_VERSION, getModel, listModels, runModel, type RunRequest } from './registry';
export * from './contract';
export { canonicalJson, hashInput, sha256Hex } from './hash';
export { careerModel, type CareerInput, type CareerResult } from './models/career';
export { educationModel, type EducationInput, type EducationResult } from './models/education';
export {
  purchaseModel,
  type PurchaseInput,
  type PurchaseResult,
  type PurchasePath,
  type LoanRow,
} from './models/purchase';
export {
  HIGH_IMPACT_SHARE,
  RANK_LIMITS,
  SWEEP_LIMITS,
  SensitivityRequestError,
  metricsFor,
  rankSensitivity,
  readMetric,
  decimalDifference,
  runSweep,
  sensitivityOptions,
  sweepValues,
  type MetricDef,
  type ParamKind,
  type RankResult,
  type RankRow,
  type SensitivityOptions,
  type SensitivityPoint,
  type SweepRequest,
  type SweepResult,
} from './sensitivity';
