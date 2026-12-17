import { InvalidInputError } from './contract';
import { D, type Dec } from './money';
import { getModel } from './registry';

/**
 * One-variable-at-a-time sensitivity: change one input over a range while every other input is held exactly as
 * it is, recalculate with the same model, and report how a chosen result metric moves. Pure and deterministic.
 * It describes how the model responds to a changed assumption; it is not a forecast and carries no probability.
 */

export type ParamKind = 'money' | 'percent';

interface ParamDef {
  field: string;
  label: string;
  kind: ParamKind;
}

/** Inputs that may be varied: continuous amounts and rates. Structural inputs (months, counts) are never varied. */
const PARAMS: Record<string, ParamDef[]> = {
  'career-cashflow': [
    { field: 'startingMonthlyIncome', label: 'Current monthly income', kind: 'money' },
    { field: 'monthlyExpenses', label: 'Monthly expenses', kind: 'money' },
    {
      field: 'expectedMonthlyIncomeAfterTransition',
      label: 'Expected monthly income after the change',
      kind: 'money',
    },
    { field: 'incomeDuringGap', label: 'Income during the gap', kind: 'money' },
    { field: 'oneTimeTransitionCost', label: 'One-time transition cost', kind: 'money' },
    { field: 'monthlyRecurringLearningCost', label: 'Monthly learning cost', kind: 'money' },
    { field: 'annualIncomeGrowthRate', label: 'Annual income growth', kind: 'percent' },
    { field: 'currentSavings', label: 'Current savings', kind: 'money' },
  ],
  'education-cost': [
    { field: 'tuitionTotal', label: 'Total tuition', kind: 'money' },
    { field: 'monthlyLivingCost', label: 'Monthly living cost', kind: 'money' },
    { field: 'currentMonthlyIncome', label: 'Current monthly income', kind: 'money' },
    { field: 'oneTimeFees', label: 'One-time fees', kind: 'money' },
    { field: 'relocationCost', label: 'Relocation cost', kind: 'money' },
    { field: 'scholarshipAmount', label: 'Scholarship amount', kind: 'money' },
    { field: 'incomeDuringStudy', label: 'Income during study', kind: 'money' },
    { field: 'postStudyMonthlyIncome', label: 'Post-study monthly income', kind: 'money' },
    { field: 'fundingAvailable', label: 'Funding available', kind: 'money' },
  ],
  'purchase-cost': [
    { field: 'purchasePrice', label: 'Purchase price', kind: 'money' },
    { field: 'fees', label: 'Fees', kind: 'money' },
    { field: 'downPayment', label: 'Down payment', kind: 'money' },
    { field: 'annualInterestRate', label: 'Annual interest rate', kind: 'percent' },
    { field: 'monthlyMaintenance', label: 'Monthly maintenance', kind: 'money' },
    { field: 'monthlyInsurance', label: 'Monthly insurance', kind: 'money' },
    { field: 'monthlyUsageCost', label: 'Monthly usage cost', kind: 'money' },
    { field: 'resaleValueAtEnd', label: 'Resale value at the end', kind: 'money' },
    { field: 'alternativeMonthlyCost', label: 'Alternative monthly cost', kind: 'money' },
  ],
};

export interface MetricDef {
  key: string;
  label: string;
}

type R = Record<string, unknown>;
const asNum = (v: unknown): string | null =>
  typeof v === 'string' || typeof v === 'number' ? String(v) : null;

/** The result numbers sensitivity can track, read from a result so purchase paths appear only when present. */
export function metricsFor(modelId: string, result: unknown): MetricDef[] {
  const r = (result ?? {}) as R;
  if (modelId === 'career-cashflow')
    return [
      { key: 'endingCumulativeNetCashFlow', label: 'Ending cumulative net cash flow' },
      { key: 'lowestCumulativeNetCashFlow', label: 'Lowest cumulative net cash flow' },
      { key: 'totalIncome', label: 'Total income' },
    ];
  if (modelId === 'education-cost')
    return [
      { key: 'endingCumulativeNetDifference', label: 'Ending cumulative net difference' },
      { key: 'totalEconomicCost', label: 'Total economic cost' },
      { key: 'netCashRequirement', label: 'Net cash requirement' },
    ];
  if (modelId === 'purchase-cost') {
    const paths = Array.isArray(r.paths) ? (r.paths as R[]) : [];
    return paths.flatMap((p) => [
      { key: `totalCost:${String(p.key)}`, label: `Total cost — ${String(p.label)}` },
      { key: `averageMonthlyCost:${String(p.key)}`, label: `Average monthly cost — ${String(p.label)}` },
    ]);
  }
  return [];
}

export function readMetric(result: unknown, metricKey: string): string | null {
  const r = (result ?? {}) as R;
  const [name, pathKey] = metricKey.split(':');
  if (pathKey !== undefined) {
    const path = (Array.isArray(r.paths) ? (r.paths as R[]) : []).find((p) => p.key === pathKey);
    return path ? asNum(path[name!]) : null;
  }
  return asNum(r[name!]);
}

export interface SensitivityOptions {
  parameters: Array<{ field: string; label: string; kind: ParamKind; baseValue: string }>;
  metrics: MetricDef[];
}

function baseOutput(modelId: string, modelVersion: string, input: unknown) {
  const model = getModel(modelId, modelVersion);
  const validated = model.validate(input) as R;
  return { model, validated, out: model.calculate(validated) };
}

/** What can be varied for this input (only values that are actually provided) and which metrics exist. */
export function sensitivityOptions(
  modelId: string,
  modelVersion: string,
  input: unknown,
): SensitivityOptions {
  const { validated, out } = baseOutput(modelId, modelVersion, input);
  return {
    parameters: (PARAMS[modelId] ?? [])
      .filter((p) => typeof validated[p.field] === 'string')
      .map((p) => ({ ...p, baseValue: validated[p.field] as string })),
    metrics: metricsFor(modelId, out.result),
  };
}

export interface SensitivityPoint {
  /** The tested value of the changed input. */
  value: string;
  /** The metric at this value; null when the changed input made the input invalid (see `problem`). */
  metric: string | null;
  problem?: string;
}

export interface SweepResult {
  field: string;
  label: string;
  kind: ParamKind;
  metricKey: string;
  baseValue: string;
  baseMetric: string | null;
  points: SensitivityPoint[];
  /** Spread of the metric over the tested range. */
  impact: { min: string; max: string; range: string } | null;
  /** Every other provided input, unchanged. */
  heldConstant: Array<{ field: string; label: string; value: string }>;
}

export const SWEEP_LIMITS = { minSteps: 3, maxSteps: 21 } as const;

const dp = (kind: ParamKind) => (kind === 'money' ? 2 : 4);
const text = (d: Dec, kind: ParamKind) => d.toDecimalPlaces(dp(kind), D.ROUND_HALF_UP).toFixed(dp(kind));

export class SensitivityRequestError extends Error {
  constructor(
    readonly code: 'UNKNOWN_PARAMETER' | 'NOT_PROVIDED' | 'BAD_RANGE' | 'UNKNOWN_METRIC',
    message: string,
  ) {
    super(message);
  }
}

/** Evenly spaced values from low to high (inclusive). */
export function sweepValues(low: string, high: string, steps: number, kind: ParamKind): string[] {
  if (!Number.isInteger(steps) || steps < SWEEP_LIMITS.minSteps || steps > SWEEP_LIMITS.maxSteps)
    throw new SensitivityRequestError(
      'BAD_RANGE',
      `Use between ${SWEEP_LIMITS.minSteps} and ${SWEEP_LIMITS.maxSteps} steps.`,
    );
  const lo = new D(low);
  const hi = new D(high);
  if (!lo.isFinite() || !hi.isFinite() || lo.gt(hi))
    throw new SensitivityRequestError('BAD_RANGE', 'The low value must not be above the high value.');
  const step = hi.minus(lo).div(steps - 1);
  return Array.from({ length: steps }, (_, i) => text(i === steps - 1 ? hi : lo.plus(step.times(i)), kind));
}

function evaluate(
  modelId: string,
  modelVersion: string,
  validated: R,
  field: string,
  value: string,
  metricKey: string,
): SensitivityPoint {
  try {
    const { out } = baseOutput(modelId, modelVersion, { ...validated, [field]: value });
    return { value, metric: readMetric(out.result, metricKey) };
  } catch (e) {
    if (e instanceof InvalidInputError)
      return { value, metric: null, problem: e.issues[0]?.message ?? 'This value is not allowed.' };
    throw e;
  }
}

function summarise(points: SensitivityPoint[]): SweepResult['impact'] {
  const nums = points
    .map((p) => (p.metric === null ? null : new D(p.metric)))
    .filter((n): n is Dec => n !== null);
  if (nums.length === 0) return null;
  const min = nums.reduce((a, b) => (b.lt(a) ? b : a));
  const max = nums.reduce((a, b) => (b.gt(a) ? b : a));
  return { min: min.toFixed(2), max: max.toFixed(2), range: max.minus(min).toFixed(2) };
}

function resolveParam(modelId: string, validated: R, field: string): ParamDef {
  const p = (PARAMS[modelId] ?? []).find((x) => x.field === field);
  if (!p) throw new SensitivityRequestError('UNKNOWN_PARAMETER', 'That input can’t be varied in this model.');
  if (typeof validated[field] !== 'string')
    throw new SensitivityRequestError('NOT_PROVIDED', `“${p.label}” has no value to vary. Enter one first.`);
  return p;
}

function heldConstant(modelId: string, validated: R, except: string) {
  return (PARAMS[modelId] ?? [])
    .filter((p) => p.field !== except && typeof validated[p.field] === 'string')
    .map((p) => ({ field: p.field, label: p.label, value: validated[p.field] as string }));
}

export interface SweepRequest {
  modelId: string;
  modelVersion: string;
  input: unknown;
  field: string;
  low: string;
  high: string;
  steps: number;
  metricKey: string;
}

/** Varies one input over [low, high]; the metric must exist for this model. */
export function runSweep(req: SweepRequest): SweepResult {
  const { validated, out } = baseOutput(req.modelId, req.modelVersion, req.input);
  const param = resolveParam(req.modelId, validated, req.field);
  if (!metricsFor(req.modelId, out.result).some((m) => m.key === req.metricKey))
    throw new SensitivityRequestError(
      'UNKNOWN_METRIC',
      'That result metric is not available for this model.',
    );
  const points = sweepValues(req.low, req.high, req.steps, param.kind).map((v) =>
    evaluate(req.modelId, req.modelVersion, validated, req.field, v, req.metricKey),
  );
  return {
    field: param.field,
    label: param.label,
    kind: param.kind,
    metricKey: req.metricKey,
    baseValue: validated[req.field] as string,
    baseMetric: readMetric(out.result, req.metricKey),
    points,
    impact: summarise(points),
    heldConstant: heldConstant(req.modelId, validated, req.field),
  };
}

export interface RankRow {
  field: string;
  label: string;
  kind: ParamKind;
  baseValue: string;
  low: SensitivityPoint;
  high: SensitivityPoint;
  /** |metric(high) − metric(low)|; null if either end could not be calculated. */
  range: string | null;
  /** True when the swing is at least HIGH_IMPACT_SHARE of the base metric's size (or of 1 when it is ~0). */
  highImpact: boolean;
}

export interface RankResult {
  metricKey: string;
  changePercent: number;
  baseMetric: string | null;
  rows: RankRow[];
  /** Provided inputs whose base value is 0, so a percentage change does nothing. */
  skippedZero: string[];
  method: string;
}

export const HIGH_IMPACT_SHARE = 0.25;
export const RANK_LIMITS = { minPercent: 1, maxPercent: 50 } as const;

/**
 * Tornado-style ranking: every provided input is moved by −p% and +p% of its own value, one at a time, and the
 * inputs are ordered by how far the metric swings. Ties keep the model's input order, so output is reproducible.
 */
export function rankSensitivity(
  req: Omit<SweepRequest, 'field' | 'low' | 'high' | 'steps'> & { changePercent: number },
): RankResult {
  if (!(req.changePercent >= RANK_LIMITS.minPercent && req.changePercent <= RANK_LIMITS.maxPercent))
    throw new SensitivityRequestError(
      'BAD_RANGE',
      `Use a change between ${RANK_LIMITS.minPercent}% and ${RANK_LIMITS.maxPercent}%.`,
    );
  const { validated, out } = baseOutput(req.modelId, req.modelVersion, req.input);
  if (!metricsFor(req.modelId, out.result).some((m) => m.key === req.metricKey))
    throw new SensitivityRequestError(
      'UNKNOWN_METRIC',
      'That result metric is not available for this model.',
    );
  const baseMetric = readMetric(out.result, req.metricKey);
  const p = new D(req.changePercent).div(100);
  const rows: RankRow[] = [];
  const skippedZero: string[] = [];
  for (const def of PARAMS[req.modelId] ?? []) {
    const raw = validated[def.field];
    if (typeof raw !== 'string') continue;
    const base = new D(raw);
    if (base.isZero()) {
      skippedZero.push(def.label);
      continue;
    }
    const lo = text(base.times(new D(1).minus(p)), def.kind);
    const hi = text(base.times(new D(1).plus(p)), def.kind);
    const low = evaluate(req.modelId, req.modelVersion, validated, def.field, lo, req.metricKey);
    const high = evaluate(req.modelId, req.modelVersion, validated, def.field, hi, req.metricKey);
    const range =
      low.metric !== null && high.metric !== null ? new D(high.metric).minus(low.metric).abs() : null;
    const scale = baseMetric === null ? new D(1) : D.max(new D(baseMetric).abs(), 1);
    rows.push({
      field: def.field,
      label: def.label,
      kind: def.kind,
      baseValue: raw,
      low,
      high,
      range: range === null ? null : range.toFixed(2),
      highImpact: range !== null && range.div(scale).gte(HIGH_IMPACT_SHARE),
    });
  }
  const order = new Map(rows.map((r, i) => [r.field, i]));
  rows.sort((a, b) => {
    const d = new D(b.range ?? -1).comparedTo(new D(a.range ?? -1));
    return d !== 0 ? d : order.get(a.field)! - order.get(b.field)!;
  });
  return {
    metricKey: req.metricKey,
    changePercent: req.changePercent,
    baseMetric,
    rows,
    skippedZero,
    method: `Each input is moved to ${req.changePercent}% below and ${req.changePercent}% above its own value, one at a time, with all other inputs unchanged. Inputs are ordered by how far the result moves. A swing of at least ${HIGH_IMPACT_SHARE * 100}% of the base result is marked high impact.`,
  };
}

/** Exact `a − b` as a 2-decimal string, for comparing an actual value with an expected one. */
export function decimalDifference(a: string, b: string): string {
  return new D(a).minus(new D(b)).toFixed(2);
}
