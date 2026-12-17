import type { ProvenanceItem } from '@whatif/contracts';
import type { CalculationWarning } from '@whatif/decision-engine';
import { assumptionKey, type AssumptionRow } from '../inputs/resolve';

export interface InputVariable {
  id: string;
  key: string;
  label: string;
  perOption: boolean;
  dataType: string;
  currencyCode: string | null;
}

export interface ModelRequest {
  modelId: string;
  modelVersion: string;
  /** Null for models that calculate the whole decision (purchase). */
  option: { id: string; name: string } | null;
  input: Record<string, unknown>;
  /** Notes from assembling the input (for example an optional input marked unknown). */
  warnings: CalculationWarning[];
  /** Where each engine input came from (kept with the snapshot). */
  provenance: ProvenanceItem[];
}

export class InputAssemblyError extends Error {
  constructor(
    readonly code: 'NO_MODEL' | 'CURRENCY_MISSING' | 'CURRENCY_MIXED' | 'INPUT_MISSING',
    message: string,
  ) {
    super(message);
  }
}

interface Field {
  /** Engine input field. */
  to: string;
  /** Template variable key. */
  key: string;
  required?: boolean;
  /** Optional conversion of the stored value into the engine's representation. */
  map?: (v: unknown) => unknown;
}

/**
 * Which template variables feed which engine input field. This is the only place that knows both vocabularies;
 * it never invents values: a missing optional input is omitted (the engine discloses it) and a missing required
 * input is an error.
 */
const FIELDS: Record<string, { perOption: boolean; fields: Field[] }> = {
  'career-cashflow': {
    perOption: true,
    fields: [
      { to: 'horizonMonths', key: 'projectionHorizonMonths', required: true },
      { to: 'startingMonthlyIncome', key: 'currentMonthlyIncome', required: true },
      { to: 'monthlyExpenses', key: 'monthlyExpenses', required: true },
      { to: 'expectedMonthlyIncomeAfterTransition', key: 'expectedMonthlyIncomeByOption', required: true },
      { to: 'transitionDurationMonths', key: 'transitionDurationMonths' },
      { to: 'incomeGapMonths', key: 'incomeGapMonths' },
      { to: 'incomeDuringGap', key: 'incomeDuringGap' },
      { to: 'oneTimeTransitionCost', key: 'oneTimeTrainingCost' },
      { to: 'monthlyRecurringLearningCost', key: 'monthlyTrainingCost' },
      { to: 'annualIncomeGrowthRate', key: 'annualIncomeGrowthRate' },
      { to: 'currentSavings', key: 'currentSavings' },
    ],
  },
  'education-cost': {
    perOption: true,
    fields: [
      { to: 'horizonMonths', key: 'projectionHorizonMonths', required: true },
      { to: 'studyDurationMonths', key: 'studyDurationMonths', required: true },
      { to: 'tuitionTotal', key: 'tuitionTotal', required: true },
      { to: 'monthlyLivingCost', key: 'monthlyLivingCost', required: true },
      { to: 'currentMonthlyIncome', key: 'currentMonthlyIncome', required: true },
      { to: 'oneTimeFees', key: 'oneTimeFees' },
      { to: 'relocationCost', key: 'relocationCost' },
      { to: 'scholarshipAmount', key: 'scholarshipAmount' },
      // "Months from the start" in the template; the engine wants the month number (1 = first month).
      { to: 'scholarshipTimingMonth', key: 'scholarshipTiming', map: (v) => Math.max(1, Number(v)) },
      { to: 'incomeDuringStudy', key: 'incomeDuringStudy' },
      { to: 'postStudyMonthlyIncome', key: 'postStudyMonthlyIncome' },
      { to: 'postStudyStartMonth', key: 'postStudyStartMonth' },
      { to: 'fundingAvailable', key: 'fundingAvailable' },
    ],
  },
  'purchase-cost': {
    perOption: false,
    fields: [
      { to: 'ownershipMonths', key: 'ownershipMonths', required: true },
      { to: 'purchasePrice', key: 'purchasePrice', required: true },
      { to: 'fees', key: 'fees' },
      { to: 'downPayment', key: 'downPayment' },
      { to: 'annualInterestRate', key: 'annualInterestRate' },
      { to: 'loanTermMonths', key: 'loanTermMonths' },
      { to: 'monthlyMaintenance', key: 'monthlyMaintenance' },
      { to: 'monthlyInsurance', key: 'monthlyInsurance' },
      { to: 'monthlyUsageCost', key: 'monthlyUsageCost' },
      { to: 'resaleValueAtEnd', key: 'resaleValueAtEnd' },
      { to: 'alternativeMonthlyCost', key: 'alternativeMonthlyCost' },
    ],
  },
};

/** The template variable that feeds an engine input field (null when the field is not template-bound). */
export function variableKeyFor(modelId: string, field: string): string | null {
  return FIELDS[modelId]?.fields.find((f) => f.to === field)?.key ?? null;
}

export interface BuildArgs {
  bindings: ReadonlyArray<{ modelId: string; modelVersion: string }>;
  variables: readonly InputVariable[];
  options: ReadonlyArray<{ id: string; name: string }>;
  resolved: ReadonlyMap<string, AssumptionRow>;
}

/** The single currency of the decision's money inputs. Mixing currencies is rejected, never converted. */
export function decisionCurrency(variables: readonly InputVariable[]): string {
  const money = variables.filter((v) => v.dataType === 'MONEY');
  const codes = new Set(money.map((v) => v.currencyCode));
  if (codes.has(null))
    throw new InputAssemblyError('CURRENCY_MISSING', 'Choose a currency for the money inputs first.');
  if (codes.size > 1)
    throw new InputAssemblyError(
      'CURRENCY_MIXED',
      'Money inputs use different currencies. Use one currency per decision.',
    );
  const [only] = [...codes];
  if (!only)
    throw new InputAssemblyError('CURRENCY_MISSING', 'This decision has no money inputs to calculate with.');
  return only;
}

export function buildModelRequests(args: BuildArgs): ModelRequest[] {
  const bindings = args.bindings.filter((b) => FIELDS[b.modelId]);
  if (bindings.length === 0)
    throw new InputAssemblyError('NO_MODEL', 'This kind of decision has no calculation model yet.');
  const currency = decisionCurrency(args.variables);
  const byKey = new Map(args.variables.map((v) => [v.key, v]));
  const out: ModelRequest[] = [];

  for (const b of bindings) {
    const spec = FIELDS[b.modelId]!;
    const targets: Array<{ id: string; name: string } | null> = spec.perOption ? [...args.options] : [null];
    for (const option of targets) {
      const input: Record<string, unknown> = { currency };
      const warnings: CalculationWarning[] = [];
      const provenance: ProvenanceItem[] = [];
      for (const f of spec.fields) {
        const v = byKey.get(f.key);
        const row = v
          ? args.resolved.get(assumptionKey(v.id, v.perOption ? (option?.id ?? null) : null))
          : undefined;
        if (!v || !row) {
          if (f.required)
            throw new InputAssemblyError(
              'INPUT_MISSING',
              `“${v?.label ?? f.key}”${option ? ` for “${option.name}”` : ''} is required.`,
            );
          continue; // optional and not provided: omitted, never zero
        }
        if (row.status === 'UNKNOWN') {
          if (f.required)
            throw new InputAssemblyError(
              'INPUT_MISSING',
              `“${v.label}”${option ? ` for “${option.name}”` : ''} is marked unknown.`,
            );
          warnings.push({
            code: 'OPTIONAL_MARKED_UNKNOWN',
            severity: 'WARNING',
            message: `“${v.label}”${option ? ` for “${option.name}”` : ''} is marked unknown and was left out of the calculation.`,
            field: f.to,
          });
          continue;
        }
        input[f.to] = f.map ? f.map(row.value) : row.value;
        provenance.push({
          field: f.to,
          variableKey: v.key,
          variableLabel: v.label,
          optionName: v.perOption ? (option?.name ?? null) : null,
          status: row.status,
          sourceDescription: row.sourceDescription ?? null,
          notes: row.notes ?? null,
          fromScenario: row.scenarioId !== null,
        });
      }
      out.push({ modelId: b.modelId, modelVersion: b.modelVersion, option, input, warnings, provenance });
    }
  }
  return out;
}
