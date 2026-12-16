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
  percentSchema,
  roundMoney,
  type Dec,
} from '../money';

const schema = z
  .object({
    currency: currencySchema,
    ownershipMonths: monthsSchema(1),
    purchasePrice: moneySchema,
    fees: optional(moneySchema),
    monthlyMaintenance: optional(moneySchema),
    monthlyInsurance: optional(moneySchema),
    monthlyUsageCost: optional(moneySchema),
    /** Estimate of what it could be sold for at the end. Missing means no resale credit, not zero value. */
    resaleValueAtEnd: optional(moneySchema),
    /** Financing is modelled only when all three are provided. */
    downPayment: optional(moneySchema),
    /** Nominal annual rate in percent, compounded monthly. */
    annualInterestRate: optional(percentSchema),
    loanTermMonths: optional(monthsSchema(1)),
    alternativeMonthlyCost: optional(moneySchema),
  })
  .strict()
  .superRefine((v, ctx) => {
    const fin = [v.downPayment, v.annualInterestRate, v.loanTermMonths];
    if (fin.some((x) => x !== null) && fin.some((x) => x === null))
      ctx.addIssue({
        code: 'custom',
        path: ['downPayment'],
        message: 'Financing needs a down payment, an interest rate and a loan term together',
      });
    if (v.downPayment !== null && new D(v.downPayment).gt(v.purchasePrice))
      ctx.addIssue({
        code: 'custom',
        path: ['downPayment'],
        message: 'The down payment cannot exceed the purchase price',
      });
    if (v.annualInterestRate !== null && new D(v.annualInterestRate).lt(0))
      ctx.addIssue({
        code: 'custom',
        path: ['annualInterestRate'],
        message: 'Interest rate cannot be negative',
      });
  });

export type PurchaseInput = z.output<typeof schema>;

export interface LoanRow {
  month: number;
  payment: string;
  interest: string;
  principal: string;
  balance: string;
}

export interface PurchasePath {
  key: 'OUTRIGHT' | 'FINANCED' | 'ALTERNATIVE';
  label: string;
  totalCost: string;
  averageMonthlyCost: string;
  /** Cumulative cost at month 0..ownershipMonths (index = month). */
  cumulativeCost: string[];
}

export interface PurchaseResult {
  paths: PurchasePath[];
  operatingCosts: string;
  fees: string;
  resaleCredit: string | null;
  loan: null | {
    principal: string;
    monthlyPayment: string;
    termMonths: number;
    totalInterestFullTerm: string;
    interestWithinOwnership: string;
    paidWithinOwnership: string;
    outstandingAtEnd: string;
    schedule: LoanRow[];
  };
}

interface Row {
  payment: Dec;
  interest: Dec;
  principal: Dec;
  balance: Dec;
}

function amortise(principal: Dec, annualPercent: Dec, n: number): { payment: Dec; rows: Row[] } {
  const r = annualPercent.div(1200);
  const payment = principal.isZero()
    ? ZERO
    : roundMoney(r.isZero() ? principal.div(n) : principal.times(r).div(new D(1).minus(r.plus(1).pow(-n))));
  const rows: Row[] = [];
  let balance = principal;
  for (let m = 1; m <= n; m += 1) {
    const interest = roundMoney(balance.times(r));
    const princ = m === n || payment.minus(interest).gt(balance) ? balance : payment.minus(interest);
    balance = balance.minus(princ);
    rows.push({ payment: princ.plus(interest), interest, principal: princ, balance });
  }
  return { payment, rows };
}

function calculate(i: PurchaseInput): ModelOutput<PurchaseResult> {
  const O = i.ownershipMonths;
  const price = new D(i.purchasePrice);
  const fees = new D(i.fees ?? 0);
  const ops = new D(i.monthlyMaintenance ?? 0).plus(i.monthlyInsurance ?? 0).plus(i.monthlyUsageCost ?? 0);
  const resale = i.resaleValueAtEnd === null ? null : new D(i.resaleValueAtEnd);
  const resaleCredit = resale ?? ZERO;

  const cumulative = (upfront: Dec, monthly: (m: number) => Dec, atEnd: Dec): Dec[] => {
    const out: Dec[] = [upfront];
    let c = upfront;
    for (let m = 1; m <= O; m += 1) {
      c = c.plus(monthly(m));
      out.push(m === O ? c.plus(atEnd) : c);
    }
    return out;
  };
  const toPath = (key: PurchasePath['key'], label: string, s: Dec[]): PurchasePath => {
    const total = s[s.length - 1]!;
    return {
      key,
      label,
      totalCost: fmt(total),
      averageMonthlyCost: fmt(total.div(O)),
      cumulativeCost: s.map(fmt),
    };
  };

  const paths: PurchasePath[] = [
    toPath(
      'OUTRIGHT',
      'Buy outright',
      cumulative(price.plus(fees), () => ops, resaleCredit.negated()),
    ),
  ];
  const warnings: CalculationWarning[] = [
    {
      code: 'NOMINAL_PRE_TAX',
      severity: 'INFO',
      message:
        'Values are nominal and before tax. Total cost is cash out minus any resale estimate; it is not an investment return and gives no tax or legal advice.',
    },
  ];

  let loan: PurchaseResult['loan'] = null;
  if (i.downPayment !== null && i.annualInterestRate !== null && i.loanTermMonths !== null) {
    const down = new D(i.downPayment);
    const principal = price.minus(down);
    const n = i.loanTermMonths;
    const { payment, rows } = amortise(principal, new D(i.annualInterestRate), n);
    const within = rows.slice(0, Math.min(n, O));
    const paidWithin = within.reduce((a, r) => a.plus(r.payment), ZERO);
    const interestWithin = within.reduce((a, r) => a.plus(r.interest), ZERO);
    const totalInterest = rows.reduce((a, r) => a.plus(r.interest), ZERO);
    const outstanding = n > O ? rows[O - 1]!.balance : ZERO;
    const monthly = (m: number) => (m <= n ? rows[m - 1]!.payment : ZERO).plus(ops);
    paths.push(
      toPath(
        'FINANCED',
        'Finance the purchase',
        cumulative(down.plus(fees), monthly, outstanding.minus(resaleCredit)),
      ),
    );
    loan = {
      principal: fmt(principal),
      monthlyPayment: fmt(payment),
      termMonths: n,
      totalInterestFullTerm: fmt(totalInterest),
      interestWithinOwnership: fmt(interestWithin),
      paidWithinOwnership: fmt(paidWithin),
      outstandingAtEnd: fmt(outstanding),
      schedule: rows.map((r, k) => ({
        month: k + 1,
        payment: fmt(r.payment),
        interest: fmt(r.interest),
        principal: fmt(r.principal),
        balance: fmt(r.balance),
      })),
    };
    if (n > O)
      warnings.push({
        code: 'LOAN_LONGER_THAN_OWNERSHIP',
        severity: 'WARNING',
        message: `The loan runs ${n} months but you keep the item ${O} months. The ${fmt(outstanding)} ${i.currency} still owed at the end is counted as repaid then.`,
        field: 'loanTermMonths',
      });
    if (n < O)
      warnings.push({
        code: 'LOAN_SHORTER_THAN_OWNERSHIP',
        severity: 'INFO',
        message: `The loan is repaid after ${n} months, before the ${O}-month ownership period ends.`,
        field: 'loanTermMonths',
      });
    if (principal.isZero())
      warnings.push({
        code: 'NO_LOAN_NEEDED',
        severity: 'INFO',
        message: 'The down payment equals the price, so nothing is financed.',
        field: 'downPayment',
      });
    if (new D(i.annualInterestRate).isZero())
      warnings.push({
        code: 'ZERO_INTEREST',
        severity: 'INFO',
        message: 'A 0% interest rate means the loan costs no interest.',
        field: 'annualInterestRate',
      });
  } else {
    warnings.push({
      code: 'NO_FINANCING_MODELLED',
      severity: 'INFO',
      message: 'No financing inputs were provided, so only the outright purchase is shown.',
    });
  }

  if (i.alternativeMonthlyCost !== null) {
    const alt = new D(i.alternativeMonthlyCost);
    paths.push(
      toPath(
        'ALTERNATIVE',
        'Rent or use the alternative',
        cumulative(ZERO, () => alt, ZERO),
      ),
    );
  }

  if (resale === null)
    warnings.push({
      code: 'RESALE_NOT_PROVIDED',
      severity: 'WARNING',
      message:
        'No resale value was provided, so no resale credit is applied. That is not the same as it being worth nothing.',
      field: 'resaleValueAtEnd',
    });
  else {
    warnings.push({
      code: 'RESALE_IS_ESTIMATE',
      severity: 'INFO',
      message: 'The resale value is your estimate, not a guarantee.',
      field: 'resaleValueAtEnd',
    });
    if (resale.gt(price))
      warnings.push({
        code: 'RESALE_EXCEEDS_PRICE',
        severity: 'WARNING',
        message: 'The resale estimate is higher than the purchase price; check that this is intended.',
        field: 'resaleValueAtEnd',
      });
  }
  const notProvided: string[] = [];
  if (i.fees === null) notProvided.push('fees');
  if (i.monthlyMaintenance === null) notProvided.push('maintenance');
  if (i.monthlyInsurance === null) notProvided.push('insurance');
  if (i.monthlyUsageCost === null) notProvided.push('usage costs');
  if (notProvided.length)
    warnings.push({
      code: 'OPTIONAL_NOT_PROVIDED',
      severity: 'INFO',
      message: `Not included because not provided: ${notProvided.join(', ')}.`,
    });

  return {
    result: {
      paths,
      operatingCosts: fmt(ops.times(O)),
      fees: fmt(fees),
      resaleCredit: resale === null ? null : fmt(resale),
      loan,
    },
    warnings,
    currency: i.currency,
    units: { money: i.currency, period: 'month', rate: 'percent per year (nominal, compounded monthly)' },
  };
}

export const purchaseModel: ScenarioModel<PurchaseInput, PurchaseResult> = {
  id: 'purchase-cost',
  version: '1',
  validate: (input) => parseWith(schema, input),
  calculate,
  explain: () => ({
    formulas: [
      'Outright total cost = price + fees + (maintenance + insurance + usage) × ownership months − resale estimate.',
      'Financed amount = price − down payment. Monthly rate = annual nominal rate ÷ 12. Payment = P·r ÷ (1 − (1 + r)^−n), or P ÷ n at 0%.',
      'Each month: interest = balance × monthly rate (rounded to cents); principal = payment − interest; the final payment clears the remaining balance.',
      'Financed total cost = down payment + fees + payments within ownership + balance still owed at the end + operating costs − resale estimate.',
      'Average monthly cost = total cost ÷ ownership months. Alternative total = alternative monthly cost × ownership months.',
    ],
    assumptions: [
      'Interest is a nominal annual rate compounded monthly. Payments are made at the end of each month.',
      'Any loan balance remaining when ownership ends is repaid at that point.',
      'Operating costs are constant. Values are nominal, before tax, in one currency.',
      'A missing resale value applies no resale credit (it is not assumed to be zero value) and raises a warning.',
    ],
    limitations: [
      'No depreciation, taxes, inflation, insurance advice or variable-rate loans.',
      'Compare cumulative cost, not just the monthly payment.',
    ],
  }),
};
