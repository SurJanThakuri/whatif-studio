import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ResultsStateDto, ScenarioDto, SnapshotDto } from '@whatif/contracts';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { decision, readiness, variable } from '@/test/fixtures';
import { mockApi, renderAt, user } from '@/test/render';
import { blockers, formatValue, viewOf, type Source } from './metrics';

// canvas is not available in jsdom; the chart is decorative next to the table, which is what is asserted
vi.mock('./EChart', () => ({
  default: ({ ariaLabel }: { ariaLabel: string }) => <div role="img" aria-label={ariaLabel} />,
}));
afterEach(() => vi.unstubAllGlobals());

const month = (m: number, cum: string) => ({
  month: m,
  income: '0',
  expenses: '0',
  learningCost: '0',
  oneTimeCost: '0',
  netCashFlow: '0',
  cumulativeNetCashFlow: cum,
});
const snap = (over: Partial<SnapshotDto> & { name: string; cum: string[]; ending: string }): SnapshotDto => ({
  id: `s-${over.name}`,
  runId: 'r',
  scenarioId: null,
  scenarioName: null,
  optionId: `o-${over.name}`,
  optionName: over.name,
  modelId: 'career-cashflow',
  modelVersion: '1',
  engineVersion: '1.0.0',
  templateId: 'career-v1',
  templateVersion: '1.1.0',
  currency: 'USD',
  inputHash: 'h',
  status: 'SUCCEEDED',
  warningCount: 0,
  calculatedAt: new Date().toISOString(),
  input: { monthlyExpenses: '2000' },
  provenance: [
    {
      field: 'monthlyExpenses',
      variableKey: 'monthlyExpenses',
      variableLabel: 'Monthly expenses',
      optionName: null,
      status: 'ESTIMATE' as const,
      sourceDescription: 'Bank statements',
      notes: null,
      fromScenario: false,
    },
  ],
  warnings: [],
  units: {},
  explanation: {
    formulas: ['Net = income − expenses'],
    assumptions: ['Constant monthly income'],
    limitations: ['No taxes'],
  },
  result: {
    series: over.cum.map((c, i) => month(i + 1, c)),
    totalIncome: '100.00',
    totalExpenses: '60.00',
    transitionCosts: '0.00',
    endingCumulativeNetCashFlow: over.ending,
    breakEvenMonth: 0,
    lowestCumulativeNetCashFlow: '0.00',
    runway: null,
  },
  ...('optionName' in over ? {} : {}),
});

describe('metrics', () => {
  it('reads career series and headline numbers; unknown models yield nothing instead of a guess', () => {
    const v = viewOf(snap({ name: 'Stay', cum: ['10.00', '20.00'], ending: '20.00' }))!;
    expect(v.horizonMonths).toBe(2);
    expect(v.timelines[0]).toMatchObject({ label: 'Stay', xs: [1, 2], values: ['10.00', '20.00'] });
    expect(v.scalars[0]!.metrics.find((m) => m.key === 'endingCumulativeNetCashFlow')!.value).toBe('20.00');
    expect(viewOf({ ...snap({ name: 'x', cum: [], ending: '0' }), modelId: 'mystery' })).toBeNull();
  });

  it('blocks comparing different currencies or horizons, and says why', () => {
    const s = (id: string, currency: string, h: number): Source => ({
      id,
      name: id,
      stale: false,
      currency,
      horizonMonths: h,
      views: [],
    });
    expect(blockers([s('a', 'USD', 6), s('b', 'USD', 6)])).toEqual([]);
    expect(blockers([s('a', 'USD', 6), s('b', 'EUR', 6)])[0]).toMatchObject({ code: 'CURRENCY' });
    expect(blockers([s('a', 'USD', 6), s('b', 'USD', 12)])[0]!.message).toMatch(/6 and 12 months/);
  });

  it('formats break-even and missing values in words', () => {
    expect(formatValue(null, 'months', null, 'Not within the horizon')).toBe('Not within the horizon');
    expect(formatValue(0, 'months', null)).toMatch(/month 0/i);
    expect(formatValue(3, 'months', null)).toBe('Month 3');
    expect(formatValue('1200', 'money', 'USD')).toMatch(/1.200\.00 USD|1,200\.00 USD|1200\.00 USD/);
  });
});

const d = decision({ status: 'ACTIVE' });
const url = `/decisions/${d.id}`;
const SID = 'a1111111-1111-4111-8111-111111111111';
const scenario: ScenarioDto = {
  id: SID,
  name: 'Optimistic',
  description: '',
  status: 'ACTIVE',
  copiedFromScenarioId: null,
  overrideCount: 1,
  version: 1,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  archivedAt: null,
};
const state = (over: Partial<ResultsStateDto>): ResultsStateDto => ({
  scenarioId: null,
  scenarioName: null,
  latest: null,
  stale: false,
  staleReason: null,
  ...over,
});
const latest = (snaps: SnapshotDto[]) => ({
  runId: 'r',
  calculatedAt: new Date().toISOString(),
  snapshots: snaps,
});

const sensOptions = {
  scenarioId: null,
  currency: 'USD',
  targets: [
    {
      optionId: 'o-Stay',
      optionName: 'Stay',
      parameters: [{ field: 'monthlyExpenses', label: 'Monthly expenses', kind: 'money', baseValue: '2000' }],
      metrics: [{ key: 'endingCumulativeNetCashFlow', label: 'Ending cumulative net cash flow' }],
    },
  ],
};

function open(
  base: ResultsStateDto,
  scen: ResultsStateDto | null,
  extra: Record<string, () => { status?: number; body?: unknown }> = {},
) {
  return mockApi({
    'GET /users/me': () => ({ body: { user } }),
    [`GET ${url}`]: () => ({ body: d }),
    'GET /decisions?view=active&limit=20': () => ({ body: { items: [], nextCursor: null } }),
    [`GET ${url}/variables`]: () => ({ body: { variables: [variable()] } }),
    [`GET ${url}/readiness`]: () => ({ body: readiness() }),
    [`GET ${url}/scenarios`]: () => ({ body: { scenarios: scen ? [scenario] : [] } }),
    [`GET ${url}/results`]: () => ({ body: base }),
    [`GET ${url}/sensitivity/options`]: () => ({ body: sensOptions }),
    ...extra,
    [`GET ${url}/scenarios/${SID}/results`]: () => ({ body: scen ?? state({}) }),
  });
}
const go = async () => {
  renderAt(`/app/decisions/${d.id}`);
  await userEvent.click(await screen.findByRole('tab', { name: 'Results' }));
};

describe('results tab', () => {
  it('says what is missing when nothing has been calculated and offers to calculate', async () => {
    open(state({}), null);
    await go();
    expect(await screen.findByText(/nothing to show yet/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /calculate baseline/i })).toBeInTheDocument();
  });

  it('shows a chart with a text summary and a table of the same numbers, with currency and horizon stated', async () => {
    const stay = snap({ name: 'Stay', cum: ['100.00', '200.00'], ending: '200.00' });
    const move = snap({ name: 'Move', cum: ['-50.00', '300.00'], ending: '300.00' });
    open(state({ latest: latest([stay, move]) }), null);
    await go();
    expect(await screen.findByText(/currency: usd\. horizon: 2 months/i)).toBeInTheDocument();
    expect(
      screen.getByText(/At month 2, Move is highest \(300\.00 USD\) and Stay is lowest \(200\.00 USD\)/),
    ).toBeInTheDocument();
    const table = screen.getByRole('table', { name: /cumulative net cash flow \(USD\), by month/i });
    expect(within(table).getByRole('columnheader', { name: 'Stay' })).toBeInTheDocument();
    expect(within(table).getByText('-50.00')).toBeInTheDocument();
    expect(
      await screen.findByRole('img', { name: /cumulative net cash flow chart\. At month 2/i }),
    ).toBeInTheDocument();
  });

  it('switches to a headline metric and compares baseline with a scenario', async () => {
    const a = snap({ name: 'Stay', cum: ['1.00'], ending: '10.00' });
    const b = { ...snap({ name: 'Stay', cum: ['1.00'], ending: '40.00' }), id: 's-scen', scenarioId: SID };
    open(
      state({ latest: latest([a]) }),
      state({ scenarioId: SID, scenarioName: 'Optimistic', latest: latest([b]) }),
    );
    await go();
    await userEvent.selectOptions(await screen.findByLabelText('Metric'), 'endingCumulativeNetCashFlow');
    const table = await screen.findByRole('table', { name: /ending cumulative net cash flow/i });
    expect(within(table).getByRole('columnheader', { name: 'Baseline' })).toBeInTheDocument();
    expect(within(table).getByRole('columnheader', { name: 'Optimistic' })).toBeInTheDocument();
    expect(within(table).getByText('10.00 USD')).toBeInTheDocument();
    expect(within(table).getByText('40.00 USD')).toBeInTheDocument();
  });

  it('flags out-of-date results and leaves not-calculated scenarios out of the comparison', async () => {
    const a = snap({ name: 'Stay', cum: ['1.00'], ending: '10.00' });
    open(
      state({ latest: latest([a]), stale: true, staleReason: 'INPUTS_CHANGED' }),
      state({ scenarioId: SID }),
    );
    await go();
    expect(await screen.findByText(/out of date: baseline/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Optimistic \(not calculated\)/)).toBeDisabled();
    expect(screen.getByRole('button', { name: /calculate optimistic/i })).toBeInTheDocument();
  });

  it('blocks a comparison across different horizons instead of drawing it', async () => {
    const a = snap({ name: 'Stay', cum: ['1.00', '2.00'], ending: '2.00' });
    const b = { ...snap({ name: 'Stay', cum: ['1.00', '2.00', '3.00'], ending: '3.00' }), scenarioId: SID };
    open(state({ latest: latest([a]) }), state({ scenarioId: SID, latest: latest([b]) }));
    await go();
    expect(await screen.findByText(/different time horizons \(2 and 3 months\)/i)).toBeInTheDocument();
    expect(screen.queryByRole('table', { name: /cumulative net cash flow/i })).not.toBeInTheDocument();
  });
});

describe('sensitivity and provenance', () => {
  const stay = snap({ name: 'Stay', cum: ['100.00', '200.00'], ending: '200.00' });
  const rank = {
    mode: 'rank',
    scenarioId: null,
    optionId: 'o-Stay',
    optionName: 'Stay',
    currency: 'USD',
    note: 'Shows how this result responds when one assumption changes. It is not a forecast and says nothing about how likely any value is.',
    rank: {
      metricKey: 'endingCumulativeNetCashFlow',
      changePercent: 10,
      baseMetric: '6000.00',
      skippedZero: [],
      method: 'Each input is moved to 10% below and 10% above its own value, one at a time.',
      rows: [
        {
          field: 'monthlyExpenses',
          label: 'Monthly expenses',
          kind: 'money',
          baseValue: '2000',
          low: { value: '1800.00', metric: '7200.00' },
          high: { value: '2200.00', metric: '4800.00' },
          range: '2400.00',
          highImpact: true,
        },
      ],
    },
  };

  it('shows where each input came from, as recorded', async () => {
    open(state({ latest: latest([stay]) }), null);
    await go();
    await userEvent.click(await screen.findByText('Inputs and where they came from'));
    expect(await screen.findByText('Bank statements')).toBeInTheDocument();
    expect(screen.getByRole('rowheader', { name: 'Monthly expenses' })).toBeInTheDocument();
  });

  it('ranks assumptions, flags high impact and says it is not a forecast', async () => {
    const calls = open(state({ latest: latest([stay]) }), null, {
      [`POST ${url}/sensitivity`]: () => ({ body: rank }),
    });
    await go();
    await userEvent.click(await screen.findByRole('button', { name: 'Analyse' }));
    expect(
      await screen.findByRole('table', { name: /changing each assumption by 10%/i }),
    ).toBeInTheDocument();
    expect(screen.getByText('High impact')).toBeInTheDocument();
    expect(screen.getByText(/worth checking how sure you are/i)).toBeInTheDocument();
    expect(screen.getAllByText(/not a forecast/i).length).toBeGreaterThan(0);
    expect(calls.find((c) => c.path.endsWith('/sensitivity'))?.body).toMatchObject({
      mode: 'rank',
      optionId: 'o-Stay',
      metric: 'endingCumulativeNetCashFlow',
      changePercent: 10,
    });
  });

  it('explains when the decision is not ready instead of showing controls', async () => {
    open(state({ latest: latest([stay]) }), null, {
      [`GET ${url}/sensitivity/options`]: () => ({
        status: 409,
        body: { error: { code: 'NOT_READY', message: 'x', requestId: 'r' } },
      }),
    });
    await go();
    expect(await screen.findByText(/complete the required assumptions first/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Analyse' })).not.toBeInTheDocument();
  });
});
