import { describe, expect, it } from 'vitest';
import {
  SensitivityRequestError,
  metricsFor,
  rankSensitivity,
  runSweep,
  sensitivityOptions,
  sweepValues,
} from './index';

const career = {
  currency: 'USD',
  horizonMonths: 6,
  startingMonthlyIncome: '3000',
  monthlyExpenses: '2000',
  expectedMonthlyIncomeAfterTransition: '3000',
};
const C = { modelId: 'career-cashflow', modelVersion: '1', input: career };
const ENDING = 'endingCumulativeNetCashFlow';

describe('sensitivity options', () => {
  it('offers only inputs that were actually provided, and never structural ones', () => {
    const o = sensitivityOptions(C.modelId, C.modelVersion, career);
    expect(o.parameters.map((p) => p.field)).toEqual([
      'startingMonthlyIncome',
      'monthlyExpenses',
      'expectedMonthlyIncomeAfterTransition',
    ]);
    expect(o.metrics.map((m) => m.key)).toContain(ENDING);
  });
});

describe('one-at-a-time sweep', () => {
  it('matches hand-computed values: ending cash flow = 6 × (3000 − expenses)', () => {
    const r = runSweep({
      ...C,
      field: 'monthlyExpenses',
      low: '1800',
      high: '2200',
      steps: 3,
      metricKey: ENDING,
    });
    expect(r.baseMetric).toBe('6000.00');
    expect(r.points).toEqual([
      { value: '1800.00', metric: '7200.00' },
      { value: '2000.00', metric: '6000.00' },
      { value: '2200.00', metric: '4800.00' },
    ]);
    expect(r.impact).toEqual({ min: '4800.00', max: '7200.00', range: '2400.00' });
  });

  it('is monotonic where the model is (more expenses never raise ending cash flow)', () => {
    const r = runSweep({
      ...C,
      field: 'monthlyExpenses',
      low: '0',
      high: '5000',
      steps: 11,
      metricKey: ENDING,
    });
    const ms = r.points.map((p) => Number(p.metric));
    expect(ms.every((m, i) => i === 0 || m <= ms[i - 1]!)).toBe(true);
  });

  it('is reproducible and states what was held constant', () => {
    const args = { ...C, field: 'monthlyExpenses', low: '1800', high: '2200', steps: 5, metricKey: ENDING };
    const a = runSweep(args);
    expect(runSweep(args)).toEqual(a);
    expect(a.heldConstant.map((h) => h.field)).toEqual([
      'startingMonthlyIncome',
      'expectedMonthlyIncomeAfterTransition',
    ]);
    expect(a.field).toBe('monthlyExpenses');
  });

  it('keeps unaffected metrics at the base value for inputs that do not matter', () => {
    const r = runSweep({
      ...C,
      field: 'startingMonthlyIncome',
      low: '1000',
      high: '5000',
      steps: 3,
      metricKey: ENDING,
    });
    // no transition in this input, so income before the change never occurs
    expect(new Set(r.points.map((p) => p.metric)).size).toBe(1);
  });

  it('reports an invalid tested value instead of inventing a result', () => {
    const p = {
      modelId: 'purchase-cost',
      modelVersion: '1',
      input: {
        currency: 'USD',
        ownershipMonths: 12,
        purchasePrice: '10000',
        downPayment: '2000',
        annualInterestRate: '6',
        loanTermMonths: 12,
      },
    };
    const r = runSweep({
      ...p,
      field: 'downPayment',
      low: '0',
      high: '12000',
      steps: 7,
      metricKey: 'totalCost:FINANCED',
    });
    expect(r.points.map((x) => x.value)).toEqual([
      '0.00',
      '2000.00',
      '4000.00',
      '6000.00',
      '8000.00',
      '10000.00',
      '12000.00',
    ]);
    expect(r.points[6]).toMatchObject({
      metric: null,
      problem: expect.stringMatching(/cannot exceed the purchase price/i),
    });
    expect(r.points[0]!.metric).not.toBeNull();
    expect(
      metricsFor('purchase-cost', { paths: [{ key: 'OUTRIGHT', label: 'Pay in full' }] }).map((m) => m.key),
    ).toEqual(['totalCost:OUTRIGHT', 'averageMonthlyCost:OUTRIGHT']);
  });
});

describe('bounds and refusals', () => {
  const bad = (f: () => unknown, code: string) => {
    try {
      f();
      throw new Error('did not throw');
    } catch (e) {
      expect(e).toBeInstanceOf(SensitivityRequestError);
      expect((e as SensitivityRequestError).code).toBe(code);
    }
  };
  it('refuses unsafe ranges, unknown and unset inputs and unknown metrics', () => {
    bad(() => sweepValues('1', '2', 2, 'money'), 'BAD_RANGE');
    bad(() => sweepValues('1', '2', 22, 'money'), 'BAD_RANGE');
    bad(() => sweepValues('5', '2', 5, 'money'), 'BAD_RANGE');
    bad(
      () => runSweep({ ...C, field: 'horizonMonths', low: '1', high: '2', steps: 3, metricKey: ENDING }),
      'UNKNOWN_PARAMETER',
    );
    bad(
      () => runSweep({ ...C, field: 'incomeDuringGap', low: '1', high: '2', steps: 3, metricKey: ENDING }),
      'NOT_PROVIDED',
    );
    bad(
      () => runSweep({ ...C, field: 'monthlyExpenses', low: '1', high: '2', steps: 3, metricKey: 'nope' }),
      'UNKNOWN_METRIC',
    );
    bad(() => rankSensitivity({ ...C, metricKey: ENDING, changePercent: 0 }), 'BAD_RANGE');
    bad(() => rankSensitivity({ ...C, metricKey: ENDING, changePercent: 51 }), 'BAD_RANGE');
  });
});

describe('ranking', () => {
  it('orders inputs by how far the result swings and flags high impact', () => {
    const r = rankSensitivity({ ...C, metricKey: ENDING, changePercent: 10 });
    // expected income ±10% → 4200..7800 (3600); expenses ±10% → 4800..7200 (2400); starting income → 0
    expect(r.rows.map((x) => [x.field, x.range])).toEqual([
      ['expectedMonthlyIncomeAfterTransition', '3600.00'],
      ['monthlyExpenses', '2400.00'],
      ['startingMonthlyIncome', '0.00'],
    ]);
    expect(r.rows.map((x) => x.highImpact)).toEqual([true, true, false]); // 3600/6000 and 2400/6000 ≥ 25%
    expect(r.baseMetric).toBe('6000.00');
    expect(r.method).toMatch(/one at a time/);
  });

  it('is reproducible and skips zero-valued inputs with a reason', () => {
    const input = { ...career, incomeDuringGap: '0' };
    const a = rankSensitivity({ ...C, input, metricKey: ENDING, changePercent: 20 });
    expect(rankSensitivity({ ...C, input, metricKey: ENDING, changePercent: 20 })).toEqual(a);
    expect(a.skippedZero).toEqual(['Income during the gap']);
  });
});
