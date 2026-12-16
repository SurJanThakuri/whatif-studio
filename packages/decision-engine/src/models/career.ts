import { z } from 'zod';
import type { CalculationWarning, ModelOutput, ScenarioModel } from '../contract';
import {
  D,
  ZERO,
  currencySchema,
  fmt,
  monthlyFromAnnualEffective,
  monthsSchema,
  moneySchema,
  optional,
  parseWith,
  percentSchema,
  roundMoney,
  sum,
  type Dec,
} from '../money';

const schema = z
  .object({
    currency: currencySchema,
    horizonMonths: monthsSchema(1),
    /** Income while still in the current role (before/while transitioning). */
    startingMonthlyIncome: moneySchema,
    monthlyExpenses: moneySchema,
    /** Income once the transition is complete. */
    expectedMonthlyIncomeAfterTransition: moneySchema,
    transitionDurationMonths: optional(monthsSchema(0)),
    incomeGapMonths: optional(monthsSchema(0)),
    incomeDuringGap: optional(moneySchema),
    oneTimeTransitionCost: optional(moneySchema),
    monthlyRecurringLearningCost: optional(moneySchema),
    /** Annual effective growth in percent, applied to post-transition income. */
    annualIncomeGrowthRate: optional(percentSchema),
    currentSavings: optional(moneySchema),
  })
  .strict()
  .superRefine((v, ctx) => {
    const gap = v.incomeGapMonths ?? 0;
    if (gap > v.horizonMonths)
      ctx.addIssue({
        code: 'custom',
        path: ['incomeGapMonths'],
        message: 'The income gap cannot exceed the horizon',
      });
    if (gap > 0 && v.incomeDuringGap === null)
      ctx.addIssue({
        code: 'custom',
        path: ['incomeDuringGap'],
        message:
          'Income during the gap must be stated explicitly when there is a gap (enter 0 if there is none)',
      });
    if (v.monthlyRecurringLearningCost !== null && (v.transitionDurationMonths ?? 0) === 0)
      ctx.addIssue({
        code: 'custom',
        path: ['transitionDurationMonths'],
        message:
          'A recurring learning cost needs a transition duration to say for how many months it applies',
      });
  });

export type CareerInput = z.output<typeof schema>;

export interface CareerMonth {
  month: number;
  income: string;
  expenses: string;
  learningCost: string;
  oneTimeCost: string;
  netCashFlow: string;
  cumulativeNetCashFlow: string;
}

export interface CareerResult {
  series: CareerMonth[];
  totalIncome: string;
  totalExpenses: string;
  transitionCosts: string;
  endingCumulativeNetCashFlow: string;
  /** 0 = never below the starting point; null = fell below and did not recover within the horizon. */
  breakEvenMonth: number | null;
  lowestCumulativeNetCashFlow: string;
  /** Present only when current savings were provided. */
  runway: null | { startingSavings: string; lowestBalance: string; firstNegativeMonth: number | null };
}

function calculate(i: CareerInput): ModelOutput<CareerResult> {
  const H = i.horizonMonths;
  const G = i.incomeGapMonths ?? 0;
  const T = i.transitionDurationMonths ?? 0;
  const settled = Math.max(G, T);
  const starting = new D(i.startingMonthlyIncome);
  const expected = new D(i.expectedMonthlyIncomeAfterTransition);
  const gapIncome = new D(i.incomeDuringGap ?? 0);
  const expenses = new D(i.monthlyExpenses);
  const learning = new D(i.monthlyRecurringLearningCost ?? 0);
  const oneTime = new D(i.oneTimeTransitionCost ?? 0);
  const growth = i.annualIncomeGrowthRate === null ? null : new D(i.annualIncomeGrowthRate);
  const mr = growth === null ? ZERO : monthlyFromAnnualEffective(growth);
  const growthBase = mr.plus(1);

  const series: CareerMonth[] = [];
  const incomes: Dec[] = [];
  const costs: Dec[] = [];
  let cum = ZERO;
  let trough = ZERO;
  let wentNegative = false;
  let breakEven: number | null = null;
  const savings = i.currentSavings === null ? null : new D(i.currentSavings);
  let lowestBalance = savings;
  let firstNegativeMonth: number | null = null;

  for (let m = 1; m <= H; m += 1) {
    const income =
      m <= G ? gapIncome : m <= T ? starting : roundMoney(expected.times(growthBase.pow(m - settled - 1)));
    const learn = m <= T ? learning : ZERO;
    const one = m === 1 ? oneTime : ZERO;
    const net = income.minus(expenses).minus(learn).minus(one);
    cum = cum.plus(net);
    incomes.push(income);
    costs.push(learn.plus(one));
    if (cum.lt(trough)) trough = cum;
    if (cum.lt(0)) wentNegative = true;
    else if (wentNegative && breakEven === null) breakEven = m;
    if (savings !== null) {
      const bal = savings.plus(cum);
      if (lowestBalance !== null && bal.lt(lowestBalance)) lowestBalance = bal;
      if (bal.lt(0) && firstNegativeMonth === null) firstNegativeMonth = m;
    }
    series.push({
      month: m,
      income: fmt(income),
      expenses: fmt(expenses),
      learningCost: fmt(learn),
      oneTimeCost: fmt(one),
      netCashFlow: fmt(net),
      cumulativeNetCashFlow: fmt(cum),
    });
  }
  if (!wentNegative) breakEven = 0;

  const result: CareerResult = {
    series,
    totalIncome: fmt(sum(incomes)),
    totalExpenses: fmt(expenses.times(H)),
    transitionCosts: fmt(sum(costs)),
    endingCumulativeNetCashFlow: fmt(cum),
    breakEvenMonth: breakEven,
    lowestCumulativeNetCashFlow: fmt(trough),
    runway:
      savings === null || lowestBalance === null
        ? null
        : { startingSavings: fmt(savings), lowestBalance: fmt(lowestBalance), firstNegativeMonth },
  };

  const warnings: CalculationWarning[] = [
    {
      code: 'NOMINAL_PRE_TAX',
      severity: 'INFO',
      message:
        'Values are nominal and before tax: no inflation, taxes or benefits are modelled. Cumulative cash flow is not wealth or net worth.',
    },
  ];
  const notProvided: string[] = [];
  if (i.annualIncomeGrowthRate === null) notProvided.push('income growth (income held constant)');
  if (i.oneTimeTransitionCost === null) notProvided.push('one-time transition cost');
  if (i.monthlyRecurringLearningCost === null) notProvided.push('recurring learning cost');
  if (i.currentSavings === null) notProvided.push('current savings (no runway check)');
  if (notProvided.length)
    warnings.push({
      code: 'OPTIONAL_NOT_PROVIDED',
      severity: 'INFO',
      message: `Not included because not provided: ${notProvided.join(', ')}. They are left out, not treated as a known zero.`,
    });
  if (G === H)
    warnings.push({
      code: 'GAP_FILLS_HORIZON',
      severity: 'WARNING',
      message: 'The income gap lasts the whole horizon, so the expected income never applies.',
      field: 'incomeGapMonths',
    });
  if (T > H)
    warnings.push({
      code: 'TRANSITION_EXCEEDS_HORIZON',
      severity: 'WARNING',
      message: 'The transition is longer than the horizon, so its full effect is not shown.',
      field: 'transitionDurationMonths',
    });
  if (settled < H && expected.lt(expenses))
    warnings.push({
      code: 'EXPENSES_EXCEED_INCOME',
      severity: 'WARNING',
      message:
        'After the transition, expected income is lower than monthly expenses, so cumulative cash flow keeps falling.',
      field: 'expectedMonthlyIncomeAfterTransition',
    });
  if (growth !== null && growth.gt(20))
    warnings.push({
      code: 'HIGH_GROWTH_RATE',
      severity: 'WARNING',
      message: 'An income growth rate above 20% per year is unusual; check it is intended.',
      field: 'annualIncomeGrowthRate',
    });
  if (result.runway && firstNegativeMonth !== null)
    warnings.push({
      code: 'RUNWAY_SHORTFALL',
      severity: 'WARNING',
      message: `Savings would run out in month ${firstNegativeMonth} (lowest balance ${result.runway.lowestBalance} ${i.currency}).`,
    });

  return {
    result,
    warnings,
    currency: i.currency,
    units: { money: i.currency, period: 'month', rate: 'percent per year (annual effective)' },
  };
}

export const careerModel: ScenarioModel<CareerInput, CareerResult> = {
  id: 'career-cashflow',
  version: '1',
  validate: (input) => parseWith(schema, input),
  calculate,
  explain: () => ({
    formulas: [
      'Monthly income: months in the income gap use income-during-gap; later months of the transition use your current income; after both, expected income applies.',
      'Net cash flow = income − monthly expenses − recurring learning cost (during the transition) − one-time transition cost (month 1).',
      'Cumulative net cash flow = running sum of net cash flow from month 1.',
      'Growth: monthly rate = (1 + annual effective rate)^(1/12) − 1, applied to expected income from the first month after the transition.',
      'Break-even = first month after a shortfall in which the cumulative figure returns to zero or above; 0 if it never fell below zero; none if it does not recover within the horizon.',
    ],
    assumptions: [
      'Monthly amounts are rounded to 2 decimals (half-up). Values are nominal, in one currency, before tax.',
      'Expenses are constant. Current income does not grow before the transition completes.',
      'Inputs that were not provided are left out and listed in the warnings; they are never treated as a known zero.',
    ],
    limitations: [
      'Excludes taxes, benefits, inflation, one-off bonuses and many real-world factors.',
      'A projection from your inputs, not a prediction of what will happen.',
    ],
  }),
};
