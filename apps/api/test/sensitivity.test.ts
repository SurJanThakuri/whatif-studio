import type {
  DecisionDto,
  ScenarioDto,
  SensitivityOptionsDto,
  SensitivityResponseDto,
  SimulationRunDto,
  VariableDto,
} from '@whatif/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PASSWORD, startTestApp, uniqueEmail, type TestApp } from './support/app';

let t: TestApp;
beforeAll(async () => {
  t = await startTestApp();
});
afterAll(async () => t.close());

async function user() {
  const agent = t.agent();
  const res = await agent.post('/api/v1/auth/register').send({ email: uniqueEmail(), password: PASSWORD });
  await t.prisma.user.update({ where: { id: res.body.user.id }, data: { preferredCurrency: 'USD' } });
  return agent;
}
type Agent = Awaited<ReturnType<typeof user>>;
const base = (d: { id: string }) => `/api/v1/decisions/${d.id}`;

async function career(agent: Agent, ready = true) {
  const d = (await agent.post('/api/v1/decisions').send({ title: 'C', category: 'CAREER' }))
    .body as DecisionDto;
  const vars = new Map(
    ((await agent.get(`${base(d)}/variables`)).body.variables as VariableDto[]).map((v) => [v.key, v]),
  );
  if (!ready) return { d, vars };
  const items: unknown[] = [];
  const put = (key: string, value: string | number, i: number | null = null, source?: string) =>
    items.push({
      variableId: vars.get(key)!.id,
      optionId: i === null ? null : d.options[i]!.id,
      status: 'ESTIMATE',
      value,
      sourceDescription: source ?? null,
      expectedVersion: null,
    });
  put('currentMonthlyIncome', '3000');
  put('monthlyExpenses', '2000', null, 'Last year’s bank statements');
  put('currentSavings', '1500');
  put('projectionHorizonMonths', 6);
  [0, 1, 2].forEach((i) => put('expectedMonthlyIncomeByOption', i === 0 ? '3000' : '4000', i));
  const res = await agent.put(`${base(d)}/assumptions`).send({ assumptions: items });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return { d, vars };
}
const post = (agent: Agent, d: DecisionDto, body: object) => agent.post(`${base(d)}/sensitivity`).send(body);
const STAY = (d: DecisionDto) => d.options[0]!.id;

describe('sensitivity API', () => {
  it('lists what can be varied per option, from the decision’s own provided inputs', async () => {
    const agent = await user();
    const { d } = await career(agent);
    const res = await agent.get(`${base(d)}/sensitivity/options`);
    expect(res.status).toBe(200);
    const o = res.body as SensitivityOptionsDto;
    expect(o.currency).toBe('USD');
    expect(o.targets).toHaveLength(3);
    expect(o.targets[0]!.parameters.map((p) => p.field)).toEqual([
      'startingMonthlyIncome',
      'monthlyExpenses',
      'expectedMonthlyIncomeAfterTransition',
      'currentSavings',
    ]);
    expect(o.targets[0]!.metrics.map((m) => m.key)).toContain('endingCumulativeNetCashFlow');
  });

  it('ranks inputs by impact with hand-checkable numbers, stores nothing, and is reproducible', async () => {
    const agent = await user();
    const { d } = await career(agent);
    const body = {
      mode: 'rank',
      optionId: STAY(d),
      metric: 'endingCumulativeNetCashFlow',
      changePercent: 10,
    };
    const a = await post(agent, d, body);
    expect(a.status, JSON.stringify(a.body)).toBe(200);
    const r = (a.body as SensitivityResponseDto).rank!;
    expect(r.baseMetric).toBe('6000.00');
    expect(r.rows[0]).toMatchObject({
      field: 'expectedMonthlyIncomeAfterTransition',
      range: '3600.00',
      highImpact: true,
    });
    expect(r.rows[1]).toMatchObject({ field: 'monthlyExpenses', range: '2400.00' });
    expect((a.body as SensitivityResponseDto).note).toMatch(/not a forecast/i);
    expect((await post(agent, d, body)).body).toEqual(a.body);
    expect(await t.prisma.scenarioSnapshot.count({ where: { decisionSpaceId: d.id } })).toBe(0);
  });

  it('sweeps one input and states what changed and what was held constant', async () => {
    const agent = await user();
    const { d } = await career(agent);
    const res = await post(agent, d, {
      mode: 'sweep',
      optionId: STAY(d),
      metric: 'endingCumulativeNetCashFlow',
      field: 'monthlyExpenses',
      low: '1800',
      high: '2200',
      steps: 3,
    });
    expect(res.status).toBe(200);
    const s = (res.body as SensitivityResponseDto).sweep!;
    expect(s.points.map((p) => p.metric)).toEqual(['7200.00', '6000.00', '4800.00']);
    expect(s.field).toBe('monthlyExpenses');
    expect(s.heldConstant.map((h) => h.field)).toEqual([
      'startingMonthlyIncome',
      'expectedMonthlyIncomeAfterTransition',
      'currentSavings',
    ]);
  });

  it('uses the chosen scenario’s overrides, not the baseline', async () => {
    const agent = await user();
    const { d, vars } = await career(agent);
    const sc = (await agent.post(`${base(d)}/scenarios`).send({ name: 'Lower rent' })).body
      .scenario as ScenarioDto;
    await agent.put(`${base(d)}/scenarios/${sc.id}/assumptions`).send({
      assumptions: [
        {
          variableId: vars.get('monthlyExpenses')!.id,
          optionId: null,
          status: 'ESTIMATE',
          value: '1500',
          expectedVersion: null,
        },
      ],
    });
    const res = await post(agent, d, {
      mode: 'rank',
      scenarioId: sc.id,
      optionId: STAY(d),
      metric: 'endingCumulativeNetCashFlow',
      changePercent: 10,
    });
    expect(res.body.rank.baseMetric).toBe('9000.00'); // 6 × (3000 − 1500)
    expect(
      (
        await post(agent, d, {
          mode: 'rank',
          optionId: STAY(d),
          metric: 'endingCumulativeNetCashFlow',
          changePercent: 10,
        })
      ).body.rank.baseMetric,
    ).toBe('6000.00');
  });

  it('refuses unsafe or meaningless requests with clear messages', async () => {
    const agent = await user();
    const { d } = await career(agent);
    const m = 'endingCumulativeNetCashFlow';
    const sweep = (over: object) =>
      post(agent, d, {
        mode: 'sweep',
        optionId: STAY(d),
        metric: m,
        field: 'monthlyExpenses',
        low: '1',
        high: '2',
        steps: 5,
        ...over,
      });
    expect((await sweep({ steps: 2 })).status).toBe(422);
    expect((await sweep({ steps: 500 })).status).toBe(422);
    expect((await sweep({ low: '5', high: '2' })).body.error.fields[0].message).toMatch(/low value/i);
    expect((await sweep({ field: 'projectionHorizonMonths' })).body.error.fields[0].code).toBe(
      'UNKNOWN_PARAMETER',
    );
    expect((await sweep({ field: 'incomeDuringGap' })).body.error.fields[0].code).toBe('NOT_PROVIDED');
    expect((await sweep({ metric: 'bogus' })).body.error.fields[0].code).toBe('UNKNOWN_METRIC');
    expect(
      (await post(agent, d, { mode: 'rank', optionId: STAY(d), metric: m, changePercent: 90 })).status,
    ).toBe(422);
    expect(
      (await post(agent, d, { mode: 'rank', metric: m, changePercent: 10 })).body.error.fields[0].path,
    ).toBe('optionId');
  });

  it('needs a ready decision and an owner', async () => {
    const agent = await user();
    const { d } = await career(agent, false);
    const res = await post(agent, d, { mode: 'rank', optionId: STAY(d), metric: 'x', changePercent: 10 });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('NOT_READY');
    const ready = await career(agent);
    const other = await user();
    expect(
      (await post(other, ready.d, { mode: 'rank', optionId: STAY(ready.d), metric: 'x', changePercent: 10 }))
        .status,
    ).toBe(404);
    expect((await other.get(`${base(ready.d)}/sensitivity/options`)).status).toBe(404);
  });
});

describe('input provenance on snapshots', () => {
  it('records where each input came from, as it was when the calculation ran', async () => {
    const agent = await user();
    const { d, vars } = await career(agent);
    const sc = (await agent.post(`${base(d)}/scenarios`).send({ name: 'S' })).body.scenario as ScenarioDto;
    await agent.put(`${base(d)}/scenarios/${sc.id}/assumptions`).send({
      assumptions: [
        {
          variableId: vars.get('currentMonthlyIncome')!.id,
          optionId: null,
          status: 'CONFIRMED',
          value: '3200',
          expectedVersion: null,
        },
      ],
    });
    const run = (await agent.post(`${base(d)}/scenarios/${sc.id}/simulations`).send({}))
      .body as SimulationRunDto;
    const stay = run.snapshots.find((s) => s.optionName === 'Stay in current role')!;
    const exp = stay.provenance.find((p) => p.field === 'monthlyExpenses')!;
    expect(exp).toMatchObject({
      variableLabel: 'Monthly expenses',
      status: 'ESTIMATE',
      sourceDescription: 'Last year’s bank statements',
      fromScenario: false,
    });
    expect(stay.provenance.find((p) => p.field === 'startingMonthlyIncome')).toMatchObject({
      status: 'CONFIRMED',
      fromScenario: true,
    });
    // later edits never rewrite it
    const again = await agent.get(`${base(d)}/snapshots/${stay.id}`);
    expect(again.body.provenance).toEqual(stay.provenance);
  });
});
