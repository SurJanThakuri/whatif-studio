import { z } from 'zod';
import type { CalculationWarning, ModelOutput, ScenarioModel } from '../contract';
import {
  D,
  ZERO,
  currencySchema,
  fmt,
  monthsSchema,
  moneySchema,
  optional,
  parseWith,
  type Dec,
} from '../money';

const schema = z
  .object({
    currency: currencySchema,
    horizonMonths: monthsSchema(1),
    studyDurationMonths: monthsSchema(0),
    tuitionTotal: moneySchema,
    monthlyLivingCost: moneySchema,
    oneTimeFees: optional(moneySchema),
    relocationCost: optional(moneySchema),
    scholarshipAmount: optional(moneySchema),
    /** Month (from the start) in which the scholarship is received. */
    scholarshipTimingMonth: optional(monthsSchema(1)),
    /** Baseline: income you would earn by simply continuing to work. */
    currentMonthlyIncome: moneySchema,
    incomeDuringStudy: optional(moneySchema),
    postStudyMonthlyIncome: optional(moneySchema),
    postStudyStartMonth: optional(monthsSchema(0)),
    fundingAvailable: optional(moneySchema),
  })
  .strict()
  .superRefine((v, ctx) => {
    if (v.studyDurationMonths > v.horizonMonths)
      ctx.addIssue({
        code: 'custom',
        path: ['studyDurationMonths'],
        message: 'Study duration cannot exceed the horizon',
      });
    if (v.postStudyStartMonth !== null && v.postStudyMonthlyIncome === null)
      ctx.addIssue({
        code: 'custom',
        path: ['postStudyStartMonth'],
        message: 'A post-study start month needs a post-study income',
      });
  });

export type EducationInput = z.output<typeof schema>;

export interface EducationMonth {
  month: number;
  /** Income of this option minus income of the baseline (continue working). */
  incomeDifference: string;
  /** Tuition, fees and relocation paid this month, minus any scholarship received. */
  netDirectCosts: string;
  netDifference: string;
  cumulativeNetDifference: string;
}

export interface EducationResult {
  tuitionTotal: string;
  livingCostTotal: string;
  oneTimeCosts: string;
  scholarshipOffset: string;
  incomeEarnedDuringStudy: string;
  /** Baseline income over the study period that you would have earned by continuing to work. */
  foregoneIncome: string;
  /** Tuition + one-time costs − scholarship + foregone income − income earned during study. Excludes living costs. */
  totalEconomicCost: string;
  /** Out of pocket during study: tuition + one-time costs + living costs − scholarship − income earned. */
  netCashRequirement: string;
  /** Null unless funding available was provided. */
  fundingGap: string | null;
  postStudy: {
    projected: boolean;
    monthsProjected: number;
    totalIncome: string | null;
    baselineIncomeSameMonths: string | null;
    differenceVersusBaseline: string | null;
  };
  /** Relative to the baseline. Covers the horizon when it can be projected, otherwise the study period only. */
  series: EducationMonth[];
  endingCumulativeNetDifference: string;
  /** 0 = never below the baseline; null = not reached or not defined (see breakEvenDefined). */
  breakEvenMonth: number | null;
  breakEvenDefined: boolean;
}

function calculate(i: EducationInput): ModelOutput<EducationResult> {
  const H = i.horizonMonths;
  const S = i.studyDurationMonths;
  const tuition = new D(i.tuitionTotal);
  const living = new D(i.monthlyLivingCost);
  const fees = new D(i.oneTimeFees ?? 0);
  const reloc = new D(i.relocationCost ?? 0);
  const scholarship = new D(i.scholarshipAmount ?? 0);
  const schMonth = i.scholarshipTimingMonth ?? 1;
  const current = new D(i.currentMonthlyIncome);
  const studyIncome = new D(i.incomeDuringStudy ?? 0);
  const post = i.postStudyMonthlyIncome === null ? null : new D(i.postStudyMonthlyIncome);
  const postStart = i.postStudyStartMonth ?? S;

  // Tuition is paid evenly across the study months (the last month absorbs any rounding remainder).
  const tuitionByMonth = (m: number): Dec => {
    if (tuition.isZero()) return ZERO;
    if (S === 0) return m === 1 ? tuition : ZERO;
    if (m > S) return ZERO;
    const each = tuition.div(S).toDecimalPlaces(2, D.ROUND_HALF_UP);
    return m < S ? each : tuition.minus(each.times(S - 1));
  };

  // With a study period, the post-study income must be known to project beyond it.
  const projected = S === 0 || post !== null;
  const horizonUsed = projected ? H : Math.min(S, H);
  const series: EducationMonth[] = [];
  let cum = ZERO;
  let trough = ZERO;
  let wentNegative = false;
  let breakEven: number | null = null;
  let postTotal = ZERO;
  let postBase = ZERO;
  let postMonths = 0;

  for (let m = 1; m <= horizonUsed; m += 1) {
    let optionIncome: Dec;
    if (m <= S) optionIncome = studyIncome;
    else if (post !== null && m > postStart) optionIncome = post;
    else if (S === 0)
      optionIncome = current; // no study period: the option is the baseline
    else optionIncome = ZERO; // between the end of study and the stated post-study start
    if (S > 0 && post !== null && m > S && m > postStart) {
      postTotal = postTotal.plus(post);
      postBase = postBase.plus(current);
      postMonths += 1;
    }
    const direct = tuitionByMonth(m)
      .plus(m === 1 ? fees.plus(reloc) : ZERO)
      .minus(i.scholarshipAmount !== null && m === schMonth ? scholarship : ZERO);
    const incomeDiff = optionIncome.minus(current);
    const net = incomeDiff.minus(direct);
    cum = cum.plus(net);
    if (cum.lt(trough)) trough = cum;
    if (cum.lt(0)) wentNegative = true;
    else if (wentNegative && breakEven === null) breakEven = m;
    series.push({
      month: m,
      incomeDifference: fmt(incomeDiff),
      netDirectCosts: fmt(direct),
      netDifference: fmt(net),
      cumulativeNetDifference: fmt(cum),
    });
  }
  if (!projected) breakEven = null;
  else if (!wentNegative) breakEven = 0;

  const scholarshipInHorizon = i.scholarshipAmount !== null && schMonth <= H;
  const scholarshipUsed = scholarshipInHorizon ? scholarship : ZERO;
  const livingTotal = living.times(S);
  const oneTime = fees.plus(reloc);
  const earned = studyIncome.times(S);
  const foregone = current.times(S);
  const economic = tuition.plus(oneTime).minus(scholarshipUsed).plus(foregone).minus(earned);
  const cash = tuition.plus(oneTime).plus(livingTotal).minus(scholarshipUsed).minus(earned);
  const funding = i.fundingAvailable === null ? null : new D(i.fundingAvailable);
  const hasPost = S > 0 && post !== null;

  const result: EducationResult = {
    tuitionTotal: fmt(tuition),
    livingCostTotal: fmt(livingTotal),
    oneTimeCosts: fmt(oneTime),
    scholarshipOffset: fmt(scholarshipUsed),
    incomeEarnedDuringStudy: fmt(earned),
    foregoneIncome: fmt(foregone),
    totalEconomicCost: fmt(economic),
    netCashRequirement: fmt(cash),
    fundingGap: funding === null ? null : fmt(cash.gt(funding) ? cash.minus(funding) : ZERO),
    postStudy: {
      projected: hasPost,
      monthsProjected: postMonths,
      totalIncome: hasPost ? fmt(postTotal) : null,
      baselineIncomeSameMonths: hasPost ? fmt(postBase) : null,
      differenceVersusBaseline: hasPost ? fmt(postTotal.minus(postBase)) : null,
    },
    series,
    endingCumulativeNetDifference: fmt(cum),
    breakEvenMonth: breakEven,
    breakEvenDefined: projected,
  };

  const warnings: CalculationWarning[] = [
    {
      code: 'BASELINE_DEFINITION',
      severity: 'INFO',
      message:
        'Comparison baseline: continuing to work at your current income. Living costs are not part of the economic cost because you would have them either way; they are included in the cash requirement.',
    },
    { code: 'NOMINAL_PRE_TAX', severity: 'INFO', message: 'Values are nominal and before tax.' },
  ];
  const notProvided: string[] = [];
  if (i.oneTimeFees === null) notProvided.push('one-time fees');
  if (i.relocationCost === null) notProvided.push('relocation cost');
  if (i.incomeDuringStudy === null && S > 0) notProvided.push('income during study (none is counted)');
  if (notProvided.length)
    warnings.push({
      code: 'OPTIONAL_NOT_PROVIDED',
      severity: 'INFO',
      message: `Not included because not provided: ${notProvided.join(', ')}.`,
    });
  if (S > 0 && post === null)
    warnings.push({
      code: 'POST_STUDY_NOT_PROJECTED',
      severity: 'WARNING',
      message:
        'No post-study income was provided, so only the study period is shown and no break-even is calculated.',
      field: 'postStudyMonthlyIncome',
    });
  if (hasPost && i.postStudyStartMonth === null)
    warnings.push({
      code: 'POST_STUDY_START_ASSUMED',
      severity: 'INFO',
      message:
        'No post-study start month was given; income is assumed to begin the month after studying ends.',
      field: 'postStudyStartMonth',
    });
  if (hasPost && postStart < S)
    warnings.push({
      code: 'POST_STUDY_OVERLAP',
      severity: 'WARNING',
      message:
        'Post-study income starts before studying ends; during the overlap only income during study is counted.',
      field: 'postStudyStartMonth',
    });
  if (i.scholarshipAmount !== null && i.scholarshipTimingMonth === null)
    warnings.push({
      code: 'SCHOLARSHIP_TIMING_ASSUMED',
      severity: 'INFO',
      message: 'No scholarship timing was given; it is assumed to be received in month 1.',
      field: 'scholarshipTimingMonth',
    });
  if (i.scholarshipAmount !== null && !scholarshipInHorizon)
    warnings.push({
      code: 'SCHOLARSHIP_OUTSIDE_HORIZON',
      severity: 'WARNING',
      message: 'The scholarship is received after the horizon and is not counted.',
      field: 'scholarshipTimingMonth',
    });
  if (scholarshipUsed.gt(tuition.plus(oneTime)))
    warnings.push({
      code: 'SCHOLARSHIP_EXCEEDS_COSTS',
      severity: 'WARNING',
      message:
        'The scholarship is larger than tuition and one-time costs together; check that this is intended.',
      field: 'scholarshipAmount',
    });
  if (funding === null)
    warnings.push({
      code: 'FUNDING_UNKNOWN',
      severity: 'INFO',
      message: 'No available funding was provided, so no funding gap is shown.',
      field: 'fundingAvailable',
    });
  if (cash.lt(0))
    warnings.push({
      code: 'NEGATIVE_CASH_REQUIREMENT',
      severity: 'INFO',
      message:
        'Income and scholarship exceed the out-of-pocket costs during study, so the net cash requirement is negative.',
    });

  return { result, warnings, currency: i.currency, units: { money: i.currency, period: 'month' } };
}

export const educationModel: ScenarioModel<EducationInput, EducationResult> = {
  id: 'education-cost',
  version: '1',
  validate: (input) => parseWith(schema, input),
  calculate,
  explain: () => ({
    formulas: [
      'Total economic cost = tuition + one-time costs − scholarship + foregone income − income earned during study.',
      'Foregone income = current monthly income × study months (the baseline is continuing to work).',
      'Net cash requirement = tuition + one-time costs + living costs during study − scholarship − income earned during study.',
      'Funding gap = max(0, net cash requirement − funding available), shown only when funding available is known.',
      'Monthly series is relative to the baseline: option income − baseline income − tuition/fees paid + scholarship received.',
      'Break-even = first month after a shortfall in which the cumulative difference returns to zero or above.',
    ],
    assumptions: [
      'Tuition is paid evenly over the study months; one-time costs fall in month 1.',
      'Living costs are excluded from economic cost (you have them either way) but included in the cash requirement.',
      'With no study period (0 months) the option is the baseline. Values are nominal, before tax, in one currency.',
      'Inputs that were not provided are left out and listed in the warnings, never treated as a known zero.',
    ],
    limitations: [
      'Excludes taxes, loans and interest, inflation and changes in living costs.',
      'A projection from your inputs, not a prediction.',
    ],
  }),
};
