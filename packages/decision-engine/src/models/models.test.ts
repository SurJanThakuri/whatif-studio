import { describe, expect, it } from 'vitest';
import { InvalidInputError, UnsupportedModelError } from '../contract';
import { hashInput } from '../hash';
import { ENGINE_VERSION, runModel } from '../registry';
import type { CareerResult } from './career';
import type { EducationResult } from './education';
import type { PurchaseResult } from './purchase';

const AT = '2026-01-01T00:00:00.000Z';
const run = <T>(modelId: string, input: unknown) =>
  runModel({ modelId, modelVersion: '1', input, calculatedAt: AT }) as unknown as {
    inputHash: string;
    result: T;
    warnings: Array<{ code: string; severity: string; message: string; field?: string }>;
    metadata: {
      modelId: string;
      modelVersion: string;
      engineVersion: string;
      currency?: string;
      calculatedAt: string;
    };
  };
const codes = (r: { warnings: Array<{ code: string }> }) => r.warnings.map((w) => w.code);
const invalid = (modelId: string, input: unknown) => {
  try {
    run(modelId, input);
  } catch (e) {
    if (e instanceof InvalidInputError) return e.issues;
    throw e;
  }
  throw new Error('expected InvalidInputError');
};

// ---------------------------------------------------------------- career

const career = {
  currency: 'USD',
  horizonMonths: 6,
  startingMonthlyIncome: '3000',
  monthlyExpenses: '2000',
  expectedMonthlyIncomeAfterTransition: '4000',
  transitionDurationMonths: 2,
  incomeGapMonths: 1,
  incomeDuringGap: '500',
  oneTimeTransitionCost: '1000',
  monthlyRecurringLearningCost: '200',
  currentSavings: '1500',
};

describe('career-cashflow v1', () => {
  it('golden: hand-computed gap + transition + growth-free scenario', () => {
    const r = run<CareerResult>('career-cashflow', career);
    // m1: 500 − 2000 − 200 − 1000 = −2700 · m2: 3000 − 2000 − 200 = 800 · m3–6: +2000 each
    expect(r.result.series.map((s) => s.netCashFlow)).toEqual([
      '-2700.00',
      '800.00',
      '2000.00',
      '2000.00',
      '2000.00',
      '2000.00',
    ]);
    expect(r.result.series.map((s) => s.cumulativeNetCashFlow)).toEqual([
      '-2700.00',
      '-1900.00',
      '100.00',
      '2100.00',
      '4100.00',
      '6100.00',
    ]);
    expect(r.result).toMatchObject({
      totalIncome: '19500.00',
      totalExpenses: '12000.00',
      transitionCosts: '1400.00',
      endingCumulativeNetCashFlow: '6100.00',
      breakEvenMonth: 3,
      lowestCumulativeNetCashFlow: '-2700.00',
      runway: { startingSavings: '1500.00', lowestBalance: '-1200.00', firstNegativeMonth: 1 },
    });
    expect(codes(r)).toContain('RUNWAY_SHORTFALL');
    expect(r.metadata).toMatchObject({
      modelId: 'career-cashflow',
      modelVersion: '1',
      engineVersion: ENGINE_VERSION,
      currency: 'USD',
      calculatedAt: AT,
    });
  });

  it('golden: 12% annual effective growth gives exactly +12% after twelve months', () => {
    const r = run<CareerResult>('career-cashflow', {
      currency: 'USD',
      horizonMonths: 13,
      startingMonthlyIncome: '0',
      monthlyExpenses: '0',
      expectedMonthlyIncomeAfterTransition: '1000',
      annualIncomeGrowthRate: '12',
    });
    expect(r.result.series[0]!.income).toBe('1000.00');
    expect(r.result.series[12]!.income).toBe('1120.00');
  });

  it('break-even: 0 when never below, null when it never recovers', () => {
    const stay = run<CareerResult>('career-cashflow', {
      ...career,
      incomeGapMonths: 0,
      transitionDurationMonths: 0,
      monthlyRecurringLearningCost: null,
      oneTimeTransitionCost: null,
      incomeDuringGap: null,
    });
    expect(stay.result.breakEvenMonth).toBe(0);
    const never = run<CareerResult>('career-cashflow', {
      ...career,
      expectedMonthlyIncomeAfterTransition: '1500',
    });
    expect(never.result.breakEvenMonth).toBeNull();
    expect(codes(never)).toContain('EXPENSES_EXCEED_INCOME');
  });

  it('negative growth and extreme-but-valid values stay exact', () => {
    const r = run<CareerResult>('career-cashflow', {
      currency: 'USD',
      horizonMonths: 24,
      startingMonthlyIncome: '0',
      monthlyExpenses: '0',
      expectedMonthlyIncomeAfterTransition: '999999999999999.99',
      annualIncomeGrowthRate: '-50',
    });
    expect(r.result.series[0]!.income).toBe('999999999999999.99');
    expect(Number(r.result.series[23]!.income)).toBeLessThan(Number(r.result.series[0]!.income));
  });

  it('a gap equal to the horizon never reaches expected income and says so', () => {
    const r = run<CareerResult>('career-cashflow', {
      ...career,
      horizonMonths: 4,
      incomeGapMonths: 4,
      incomeDuringGap: '0',
      transitionDurationMonths: 0,
      monthlyRecurringLearningCost: null,
    });
    expect(codes(r)).toContain('GAP_FILLS_HORIZON');
    expect(r.result.series.every((s) => s.income === '0.00')).toBe(true);
  });

  it('missing is not zero: omitted optional costs are disclosed, an explicit 0 is a known value', () => {
    const omitted = run<CareerResult>('career-cashflow', {
      ...career,
      oneTimeTransitionCost: undefined,
      currentSavings: undefined,
    });
    const explicit = run<CareerResult>('career-cashflow', {
      ...career,
      oneTimeTransitionCost: '0',
      currentSavings: '0',
    });
    const w = omitted.warnings.find((x) => x.code === 'OPTIONAL_NOT_PROVIDED');
    expect(w?.message).toContain('one-time transition cost');
    expect(w?.message).toContain('current savings');
    expect(omitted.result.runway).toBeNull();
    expect(explicit.result.runway).not.toBeNull();
    expect(omitted.inputHash).not.toBe(explicit.inputHash);
    // absent and null are the same "not provided" and hash identically
    expect(run('career-cashflow', { ...career, oneTimeTransitionCost: null }).inputHash).toBe(
      run('career-cashflow', { ...career, oneTimeTransitionCost: undefined }).inputHash,
    );
  });

  it('rejects invalid input with field paths', () => {
    expect(invalid('career-cashflow', { ...career, monthlyExpenses: '-1' }).map((i) => i.path)).toContain(
      'monthlyExpenses',
    );
    expect(invalid('career-cashflow', { ...career, monthlyExpenses: 2000 }).map((i) => i.path)).toContain(
      'monthlyExpenses',
    );
    expect(invalid('career-cashflow', { ...career, monthlyExpenses: '1.234' }).map((i) => i.path)).toContain(
      'monthlyExpenses',
    );
    expect(invalid('career-cashflow', { ...career, horizonMonths: 0 }).map((i) => i.path)).toContain(
      'horizonMonths',
    );
    expect(invalid('career-cashflow', { ...career, horizonMonths: 1.5 }).map((i) => i.path)).toContain(
      'horizonMonths',
    );
    expect(invalid('career-cashflow', { ...career, currency: 'usd' }).map((i) => i.path)).toContain(
      'currency',
    );
    expect(
      invalid('career-cashflow', { ...career, annualIncomeGrowthRate: '101' }).map((i) => i.path),
    ).toContain('annualIncomeGrowthRate');
    expect(invalid('career-cashflow', { ...career, incomeGapMonths: 7 }).map((i) => i.path)).toContain(
      'incomeGapMonths',
    );
    expect(invalid('career-cashflow', { ...career, incomeDuringGap: null }).map((i) => i.path)).toContain(
      'incomeDuringGap',
    );
    expect(
      invalid('career-cashflow', { ...career, transitionDurationMonths: 0 }).map((i) => i.path),
    ).toContain('transitionDurationMonths');
    expect(invalid('career-cashflow', { ...career, surprise: 1 }).length).toBeGreaterThan(0);
    expect(invalid('career-cashflow', null).length).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------- education

const edu = {
  currency: 'USD',
  horizonMonths: 24,
  studyDurationMonths: 12,
  tuitionTotal: '12000',
  monthlyLivingCost: '1000',
  oneTimeFees: '300',
  relocationCost: '200',
  scholarshipAmount: '2000',
  currentMonthlyIncome: '3000',
  incomeDuringStudy: '1000',
  postStudyMonthlyIncome: '5000',
  fundingAvailable: '8000',
};

describe('education-cost v1', () => {
  it('golden: economic cost, cash requirement and funding gap are distinct', () => {
    const r = run<EducationResult>('education-cost', edu);
    expect(r.result).toMatchObject({
      tuitionTotal: '12000.00',
      livingCostTotal: '12000.00',
      oneTimeCosts: '500.00',
      scholarshipOffset: '2000.00',
      incomeEarnedDuringStudy: '12000.00',
      foregoneIncome: '36000.00',
      totalEconomicCost: '34500.00', // 12000 + 500 − 2000 + 36000 − 12000
      netCashRequirement: '10500.00', // 12000 + 500 + 12000 − 2000 − 12000
      fundingGap: '2500.00',
      endingCumulativeNetDifference: '-10500.00',
      breakEvenMonth: null,
      breakEvenDefined: true,
      postStudy: {
        projected: true,
        monthsProjected: 12,
        totalIncome: '60000.00',
        baselineIncomeSameMonths: '36000.00',
        differenceVersusBaseline: '24000.00',
      },
    });
    expect(r.result.series[0]).toMatchObject({
      incomeDifference: '-2000.00',
      netDirectCosts: '-500.00',
      netDifference: '-1500.00',
    });
    expect(r.result.series[1]!.netDifference).toBe('-3000.00');
  });

  it('golden: a longer horizon finds the break-even month (17.25 months of +2000 → month 30)', () => {
    const r = run<EducationResult>('education-cost', { ...edu, horizonMonths: 60 });
    expect(r.result.breakEvenMonth).toBe(30);
    expect(r.result.series[28]!.cumulativeNetDifference).toBe('-500.00');
    expect(r.result.series[29]!.cumulativeNetDifference).toBe('1500.00');
  });

  it('shows no funding gap unless funding is known, and none when funding covers the need', () => {
    expect(
      run<EducationResult>('education-cost', { ...edu, fundingAvailable: undefined }).result.fundingGap,
    ).toBeNull();
    expect(
      run<EducationResult>('education-cost', { ...edu, fundingAvailable: '10500' }).result.fundingGap,
    ).toBe('0.00');
    expect(codes(run('education-cost', { ...edu, fundingAvailable: null }))).toContain('FUNDING_UNKNOWN');
  });

  it('does not project beyond study without post-study income and defines no break-even', () => {
    const r = run<EducationResult>('education-cost', { ...edu, postStudyMonthlyIncome: undefined });
    expect(r.result.series).toHaveLength(12);
    expect(r.result.breakEvenMonth).toBeNull();
    expect(r.result.breakEvenDefined).toBe(false);
    expect(r.result.postStudy.projected).toBe(false);
    expect(codes(r)).toContain('POST_STUDY_NOT_PROJECTED');
    // identity: with no post-study income, the study-period difference equals minus the economic cost
    expect(r.result.endingCumulativeNetDifference).toBe('-34500.00');
  });

  it('continuing to work (no study) is the baseline: nothing changes versus itself', () => {
    const r = run<EducationResult>('education-cost', {
      ...edu,
      studyDurationMonths: 0,
      tuitionTotal: '0',
      monthlyLivingCost: '0',
      oneTimeFees: undefined,
      relocationCost: undefined,
      scholarshipAmount: undefined,
      incomeDuringStudy: undefined,
      postStudyMonthlyIncome: undefined,
      fundingAvailable: undefined,
    });
    expect(r.result.totalEconomicCost).toBe('0.00');
    expect(r.result.endingCumulativeNetDifference).toBe('0.00');
    expect(r.result.breakEvenMonth).toBe(0);
  });

  it('flags overlaps, assumed timing and oversized scholarships', () => {
    const r = run('education-cost', {
      ...edu,
      postStudyStartMonth: 6,
      scholarshipAmount: '99999',
      scholarshipTimingMonth: undefined,
    });
    expect(codes(r)).toEqual(
      expect.arrayContaining([
        'POST_STUDY_OVERLAP',
        'SCHOLARSHIP_EXCEEDS_COSTS',
        'SCHOLARSHIP_TIMING_ASSUMED',
      ]),
    );
    expect(codes(run('education-cost', { ...edu, scholarshipTimingMonth: 30 }))).toContain(
      'SCHOLARSHIP_OUTSIDE_HORIZON',
    );
  });

  it('splits tuition without losing a cent', () => {
    const r = run<EducationResult>('education-cost', {
      ...edu,
      tuitionTotal: '1000.01',
      studyDurationMonths: 3,
      oneTimeFees: undefined,
      relocationCost: undefined,
      scholarshipAmount: undefined,
    });
    const paid = r.result.series.slice(0, 3).map((s) => s.netDirectCosts);
    expect(paid).toEqual(['333.34', '333.34', '333.33']);
  });

  it('rejects invalid input', () => {
    expect(invalid('education-cost', { ...edu, studyDurationMonths: 25 }).map((i) => i.path)).toContain(
      'studyDurationMonths',
    );
    expect(
      invalid('education-cost', { ...edu, postStudyMonthlyIncome: undefined, postStudyStartMonth: 14 }).map(
        (i) => i.path,
      ),
    ).toContain('postStudyStartMonth');
    expect(invalid('education-cost', { ...edu, tuitionTotal: '-5' }).length).toBeGreaterThan(0);
    expect(invalid('education-cost', { ...edu, tuitionTotal: 12000 }).length).toBeGreaterThan(0);
    expect(invalid('education-cost', { ...edu, unknownField: 1 }).length).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------- purchase

const buy = { currency: 'USD', ownershipMonths: 12, purchasePrice: '10000.00' };
const loanInput = { ...buy, downPayment: '0', annualInterestRate: '6', loanTermMonths: 12 };

describe('purchase-cost v1', () => {
  it('golden: 10,000 at 6% over 12 months → 860.66/month (standard amortisation table)', () => {
    const r = run<PurchaseResult>('purchase-cost', loanInput);
    expect(r.result.loan).toMatchObject({
      principal: '10000.00',
      monthlyPayment: '860.66',
      termMonths: 12,
      outstandingAtEnd: '0.00',
    });
    const s = r.result.loan!.schedule;
    expect(s[0]).toEqual({
      month: 1,
      payment: '860.66',
      interest: '50.00',
      principal: '810.66',
      balance: '9189.34',
    });
    // the last payment absorbs rounding so the balance is exactly zero
    expect(s[11]).toEqual({
      month: 12,
      payment: '860.70',
      interest: '4.28',
      principal: '856.42',
      balance: '0.00',
    });
    expect(r.result.loan!.totalInterestFullTerm).toBe('327.96');
  });

  it('golden: 100,000 financed at 5% for 30 years → 536.82/month', () => {
    const r = run<PurchaseResult>('purchase-cost', {
      currency: 'USD',
      ownershipMonths: 360,
      purchasePrice: '125000',
      downPayment: '25000',
      annualInterestRate: '5',
      loanTermMonths: 360,
    });
    expect(r.result.loan!.monthlyPayment).toBe('536.82');
    expect(r.result.loan!.schedule[359]!.balance).toBe('0.00');
    expect(r.result.loan!.totalInterestFullTerm).toBe('93256.52');
  });

  it('golden: outright and financed totals with operating costs and resale', () => {
    const r = run<PurchaseResult>('purchase-cost', {
      ...loanInput,
      fees: '200',
      monthlyMaintenance: '50',
      monthlyInsurance: '30',
      monthlyUsageCost: '20',
      resaleValueAtEnd: '6000',
      alternativeMonthlyCost: '900',
    });
    const by = Object.fromEntries(r.result.paths.map((p) => [p.key, p]));
    // outright: 10000 + 200 + 100×12 − 6000 = 5400
    expect(by.OUTRIGHT).toMatchObject({ totalCost: '5400.00', averageMonthlyCost: '450.00' });
    // financed: 0 down + 200 fees + payments 10327.96 (= 10000 + 327.96 interest) + 1200 ops − 6000 resale
    expect(by.FINANCED!.totalCost).toBe('5727.96'); // = outright 5400 + 327.96 interest
    expect(by.ALTERNATIVE).toMatchObject({ totalCost: '10800.00', averageMonthlyCost: '900.00' });
    expect(by.OUTRIGHT!.cumulativeCost).toHaveLength(13);
    expect(by.OUTRIGHT!.cumulativeCost[0]).toBe('10200.00');
  });

  it('a loan longer than ownership counts the balance still owed at the end', () => {
    const r = run<PurchaseResult>('purchase-cost', {
      ...buy,
      ownershipMonths: 6,
      downPayment: '0',
      annualInterestRate: '6',
      loanTermMonths: 12,
    });
    const loan = r.result.loan!;
    expect(Number(loan.outstandingAtEnd)).toBeGreaterThan(0);
    expect(loan.outstandingAtEnd).toBe(loan.schedule[5]!.balance);
    expect(codes(r)).toContain('LOAN_LONGER_THAN_OWNERSHIP');
    // total = payments within ownership + remaining balance (no ops, no resale)
    const financed = r.result.paths.find((p) => p.key === 'FINANCED')!;
    expect((Number(loan.paidWithinOwnership) + Number(loan.outstandingAtEnd)).toFixed(2)).toBe(
      financed.totalCost,
    );
  });

  it('zero interest, down payment equal to price, and a loan shorter than ownership', () => {
    const zero = run<PurchaseResult>('purchase-cost', {
      ...buy,
      downPayment: '2000',
      annualInterestRate: '0',
      loanTermMonths: 8,
    });
    expect(zero.result.loan).toMatchObject({ monthlyPayment: '1000.00', totalInterestFullTerm: '0.00' });
    expect(codes(zero)).toEqual(expect.arrayContaining(['ZERO_INTEREST', 'LOAN_SHORTER_THAN_OWNERSHIP']));
    const full = run<PurchaseResult>('purchase-cost', {
      ...buy,
      downPayment: '10000',
      annualInterestRate: '7',
      loanTermMonths: 12,
    });
    expect(full.result.loan).toMatchObject({ principal: '0.00', monthlyPayment: '0.00' });
    expect(codes(full)).toContain('NO_LOAN_NEEDED');
    expect(full.result.paths.find((p) => p.key === 'FINANCED')!.totalCost).toBe(
      full.result.paths[0]!.totalCost,
    );
  });

  it('missing resale applies no credit and warns; an explicit zero is a known value', () => {
    const missing = run<PurchaseResult>('purchase-cost', buy);
    expect(missing.result.resaleCredit).toBeNull();
    expect(codes(missing)).toContain('RESALE_NOT_PROVIDED');
    const zero = run<PurchaseResult>('purchase-cost', { ...buy, resaleValueAtEnd: '0' });
    expect(zero.result.resaleCredit).toBe('0.00');
    expect(codes(zero)).not.toContain('RESALE_NOT_PROVIDED');
    expect(missing.result.paths[0]!.totalCost).toBe(zero.result.paths[0]!.totalCost);
    expect(codes(run('purchase-cost', { ...buy, resaleValueAtEnd: '20000' }))).toContain(
      'RESALE_EXCEEDS_PRICE',
    );
  });

  it('rejects impossible financing and invalid values', () => {
    expect(
      invalid('purchase-cost', {
        ...buy,
        downPayment: '10000.01',
        annualInterestRate: '5',
        loanTermMonths: 12,
      }).map((i) => i.path),
    ).toContain('downPayment');
    expect(invalid('purchase-cost', { ...buy, downPayment: '100' }).map((i) => i.path)).toContain(
      'downPayment',
    );
    expect(invalid('purchase-cost', { ...buy, annualInterestRate: '5' }).map((i) => i.path)).toContain(
      'downPayment',
    );
    expect(
      invalid('purchase-cost', { ...buy, downPayment: '0', annualInterestRate: '-1', loanTermMonths: 12 })
        .length,
    ).toBeGreaterThan(0);
    expect(invalid('purchase-cost', { ...buy, ownershipMonths: 0 }).length).toBeGreaterThan(0);
    expect(invalid('purchase-cost', { ...buy, purchasePrice: '10,000' }).length).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------- engine-wide

describe('engine pipeline', () => {
  it('is deterministic: identical input gives identical output and hash, regardless of key order', () => {
    const a = runModel({ modelId: 'career-cashflow', modelVersion: '1', input: career, calculatedAt: AT });
    const reordered = Object.fromEntries(Object.entries(career).reverse());
    const b = runModel({ modelId: 'career-cashflow', modelVersion: '1', input: reordered, calculatedAt: AT });
    expect(b).toEqual(a);
    expect(a.inputHash).toBe(hashInput(a.input));
    expect(JSON.stringify(b)).toBe(JSON.stringify(a));
  });

  it('hashes the validated input, so equal meaning means equal hash and any change changes it', () => {
    const base = run('career-cashflow', career).inputHash;
    expect(run('career-cashflow', { ...career, monthlyExpenses: '2000.00' }).inputHash).not.toBe(base); // different text → different recorded input
    expect(run('career-cashflow', { ...career, monthlyExpenses: '2001' }).inputHash).not.toBe(base);
  });

  it('rejects unknown models and versions; there is no "latest" fallback', () => {
    expect(() => runModel({ modelId: 'nope', modelVersion: '1', input: {}, calculatedAt: AT })).toThrow(
      UnsupportedModelError,
    );
    expect(() =>
      runModel({ modelId: 'career-cashflow', modelVersion: '2', input: career, calculatedAt: AT }),
    ).toThrow(UnsupportedModelError);
  });

  it('every model explains its formulas, assumptions and limitations', () => {
    for (const id of ['career-cashflow', 'education-cost', 'purchase-cost']) {
      const input = id === 'career-cashflow' ? career : id === 'education-cost' ? edu : buy;
      const e = runModel({ modelId: id, modelVersion: '1', input, calculatedAt: AT }).explanation;
      expect(e.formulas.length, id).toBeGreaterThan(2);
      expect(e.assumptions.length, id).toBeGreaterThan(1);
      expect(e.limitations.length, id).toBeGreaterThan(0);
    }
  });

  it('always labels results as nominal and carries units', () => {
    for (const [id, input] of [
      ['career-cashflow', career],
      ['education-cost', edu],
      ['purchase-cost', buy],
    ] as const) {
      const r = run(id, input) as ReturnType<typeof run> & { metadata: { units: Record<string, string> } };
      expect(codes(r)).toContain('NOMINAL_PRE_TAX');
      expect(r.metadata.units.money).toBe('USD');
    }
  });
});

// ---------------------------------------------------------------- properties (seeded, reproducible)

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}
const money = (r: () => number, max: number) => (Math.floor(r() * max * 100) / 100).toFixed(2);

describe('properties', () => {
  it('career: cumulative = running sum; ending = income − expenses − transition costs; more expected income never lowers the ending', () => {
    const r = rng(42);
    for (let n = 0; n < 60; n += 1) {
      const H = 1 + Math.floor(r() * 60);
      const T = Math.floor(r() * Math.min(H, 12));
      const G = Math.floor(r() * (Math.min(H, 6) + 1));
      const input = {
        currency: 'EUR',
        horizonMonths: H,
        startingMonthlyIncome: money(r, 8000),
        monthlyExpenses: money(r, 6000),
        expectedMonthlyIncomeAfterTransition: money(r, 9000),
        transitionDurationMonths: T,
        incomeGapMonths: G,
        incomeDuringGap: G > 0 ? money(r, 1000) : undefined,
        oneTimeTransitionCost: money(r, 5000),
        monthlyRecurringLearningCost: T > 0 ? money(r, 500) : undefined,
        annualIncomeGrowthRate: (r() * 20 - 5).toFixed(2),
      };
      const a = run<CareerResult>('career-cashflow', input).result;
      let run1 = 0;
      for (const s of a.series) {
        run1 = Math.round((run1 + Number(s.netCashFlow)) * 100) / 100;
        expect(Number(s.cumulativeNetCashFlow)).toBeCloseTo(run1, 2);
      }
      expect(a.series).toHaveLength(H);
      const ending = Number(a.totalIncome) - Number(a.totalExpenses) - Number(a.transitionCosts);
      expect(Number(a.endingCumulativeNetCashFlow)).toBeCloseTo(ending, 2);
      const higher = run<CareerResult>('career-cashflow', {
        ...input,
        expectedMonthlyIncomeAfterTransition: (
          Number(input.expectedMonthlyIncomeAfterTransition) + 100
        ).toFixed(2),
      }).result;
      expect(Number(higher.endingCumulativeNetCashFlow)).toBeGreaterThanOrEqual(
        Number(a.endingCumulativeNetCashFlow),
      );
    }
  });

  it('purchase: principal repaid exactly, balance ends at zero, interest rises with the rate', () => {
    const r = rng(7);
    for (let n = 0; n < 40; n += 1) {
      const price = 1000 + Math.floor(r() * 500000);
      const term = 1 + Math.floor(r() * 120);
      const rate = Math.floor(r() * 150) / 10;
      const input = {
        currency: 'USD',
        ownershipMonths: term,
        purchasePrice: price.toFixed(2),
        downPayment: '0',
        annualInterestRate: rate.toFixed(1),
        loanTermMonths: term,
      };
      const loan = run<PurchaseResult>('purchase-cost', input).result.loan!;
      const principalPaid = loan.schedule.reduce((a, s) => a + Math.round(Number(s.principal) * 100), 0);
      expect(principalPaid).toBe(price * 100);
      expect(loan.schedule[term - 1]!.balance).toBe('0.00');
      expect(loan.schedule.every((s) => Number(s.balance) >= 0)).toBe(true);
      const dearer = run<PurchaseResult>('purchase-cost', {
        ...input,
        annualInterestRate: (rate + 1).toFixed(1),
      }).result.loan!;
      expect(Number(dearer.totalInterestFullTerm)).toBeGreaterThanOrEqual(Number(loan.totalInterestFullTerm));
    }
  });

  it('education: with no post-study income the study-period difference is exactly minus the economic cost', () => {
    const r = rng(99);
    for (let n = 0; n < 40; n += 1) {
      const S = 1 + Math.floor(r() * 24);
      const input = {
        currency: 'GBP',
        horizonMonths: S + Math.floor(r() * 24),
        studyDurationMonths: S,
        tuitionTotal: money(r, 60000),
        monthlyLivingCost: money(r, 3000),
        oneTimeFees: money(r, 800),
        currentMonthlyIncome: money(r, 5000),
        incomeDuringStudy: money(r, 2000),
        scholarshipAmount: money(r, 5000),
        scholarshipTimingMonth: 1 + Math.floor(r() * S),
      };
      const out = run<EducationResult>('education-cost', input).result;
      expect(Number(out.endingCumulativeNetDifference)).toBeCloseTo(-Number(out.totalEconomicCost), 2);
    }
  });
});
