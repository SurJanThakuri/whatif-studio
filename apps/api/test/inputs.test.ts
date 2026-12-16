import { randomUUID } from 'node:crypto';
import type {
  AssumptionsWriteResponse,
  DecisionDto,
  ReadinessDto,
  VariableDto,
  VariablesResponse,
} from '@whatif/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PASSWORD, startTestApp, uniqueEmail, type TestApp } from './support/app';

let t: TestApp;
beforeAll(async () => {
  t = await startTestApp();
});
afterAll(async () => t.close());

async function user(preferredCurrency?: string) {
  const agent = t.agent();
  const res = await agent.post('/api/v1/auth/register').send({ email: uniqueEmail(), password: PASSWORD });
  if (preferredCurrency)
    await t.prisma.user.update({ where: { id: res.body.user.id }, data: { preferredCurrency } });
  return agent;
}
type Agent = Awaited<ReturnType<typeof user>>;

async function decision(agent: Agent, body: Record<string, unknown> = {}) {
  const res = await agent.post('/api/v1/decisions').send({ title: 'D', category: 'CAREER', ...body });
  expect(res.status).toBe(201);
  return res.body as DecisionDto;
}
const vars = async (agent: Agent, id: string) =>
  ((await agent.get(`/api/v1/decisions/${id}/variables`)).body as VariablesResponse).variables;
const byKey = (list: VariableDto[], key: string) => {
  const v = list.find((x) => x.key === key);
  if (!v) throw new Error(`no variable ${key}`);
  return v;
};
const put = (agent: Agent, id: string, assumptions: unknown[]) =>
  agent.put(`/api/v1/decisions/${id}/assumptions`).send({ assumptions });
const ready = async (agent: Agent, id: string) =>
  (await agent.get(`/api/v1/decisions/${id}/readiness`)).body as ReadinessDto;

describe('templates registry', () => {
  it('lists published templates and serves pinned versions', async () => {
    const agent = await user();
    const list = await agent.get('/api/v1/templates');
    expect(list.status).toBe(200);
    expect(list.body.templates.map((x: { id: string }) => x.id).sort()).toEqual([
      'career-v1',
      'custom-v1',
      'education-v1',
      'purchase-v1',
    ]);
    const v = await agent.get('/api/v1/templates/career-v1/versions/1.0.0');
    expect(v.status).toBe(200);
    expect(v.body.variables.length).toBeGreaterThan(5);
    expect((await agent.get('/api/v1/templates/career-v1/versions/9.9.9')).status).toBe(404);
    expect((await agent.get('/api/v1/templates/nope')).status).toBe(404);
  });
  it('requires a session', async () => {
    expect((await t.agent().get('/api/v1/templates')).status).toBe(401);
  });
});

describe('template pinning and seeding', () => {
  it('pins the template version and copies its variables and options into the decision', async () => {
    const agent = await user('EUR');
    const d = await decision(agent);
    expect([d.templateId, d.templateVersion]).toEqual(['career-v1', '1.1.0']);
    expect(d.options.map((o) => o.name)).toEqual([
      'Stay in current role',
      'Change job or career',
      'Retrain before transitioning',
    ]);
    const list = await vars(agent, d.id);
    expect(byKey(list, 'currentMonthlyIncome')).toMatchObject({
      dataType: 'MONEY',
      required: true,
      currencyCode: 'EUR',
      sourceKind: 'TEMPLATE_DEFAULT',
    });
    expect(byKey(list, 'projectionHorizonMonths').currencyCode).toBeNull();
  });

  it('explicit options override template options, and custom has no variables', async () => {
    const agent = await user();
    const d = await decision(agent, { category: 'CUSTOM', options: ['A', 'B'] });
    expect(d.options.map((o) => o.name)).toEqual(['A', 'B']);
    expect(d.templateId).toBe('custom-v1');
    expect(await vars(agent, d.id)).toEqual([]);
  });

  it('later edits to a decision’s variables do not touch other decisions', async () => {
    const agent = await user();
    const a = await decision(agent);
    const b = await decision(agent);
    const va = byKey(await vars(agent, a.id), 'currentSavings');
    await agent
      .patch(`/api/v1/decisions/${a.id}/variables/${va.id}`)
      .send({ version: va.version, label: 'Rainy-day fund' });
    expect(byKey(await vars(agent, b.id), 'currentSavings').label).toBe('Current savings');
  });
});

describe('assumptions: validation and provenance', () => {
  it('stores values as decimal strings with provenance and returns them', async () => {
    const agent = await user('USD');
    const d = await decision(agent);
    const v = byKey(await vars(agent, d.id), 'currentMonthlyIncome');
    const res = await put(agent, d.id, [
      {
        variableId: v.id,
        status: 'CONFIRMED',
        value: '4200.50',
        sourceDescription: 'Payslip',
        expectedVersion: null,
      },
    ]);
    expect(res.status).toBe(200);
    const body = res.body as AssumptionsWriteResponse;
    expect(body.assumptions[0]).toMatchObject({
      value: '4200.5',
      status: 'CONFIRMED',
      sourceDescription: 'Payslip',
      version: 1,
      optionId: null,
    });
    expect((await agent.get(`/api/v1/decisions/${d.id}/assumptions`)).body.assumptions).toHaveLength(1);
  });

  it('keeps unknown distinct from zero', async () => {
    const agent = await user('USD');
    const d = await decision(agent);
    const v = byKey(await vars(agent, d.id), 'currentSavings');
    const zero = await put(agent, d.id, [
      { variableId: v.id, status: 'CONFIRMED', value: '0', expectedVersion: null },
    ]);
    expect(zero.body.assumptions[0].value).toBe('0');
    const unk = await put(agent, d.id, [{ variableId: v.id, status: 'UNKNOWN', expectedVersion: 1 }]);
    expect(unk.body.assumptions[0]).toMatchObject({ status: 'UNKNOWN', value: null });
    // an unknown carrying a value is rejected, and known without a value too
    expect(
      (await put(agent, d.id, [{ variableId: v.id, status: 'UNKNOWN', value: '0', expectedVersion: 2 }]))
        .status,
    ).toBe(422);
    expect(
      (await put(agent, d.id, [{ variableId: v.id, status: 'ESTIMATE', expectedVersion: 2 }])).status,
    ).toBe(422);
    // the database itself refuses the invalid combination
    const row = unk.body.assumptions[0];
    await expect(
      t.prisma.$executeRawUnsafe(
        `UPDATE decision_assumptions SET value_json = '0'::jsonb WHERE id = '${row.id}'`,
      ),
    ).rejects.toThrow();
  });

  it('rejects out-of-range, malformed and wrongly-scoped values with field errors', async () => {
    const agent = await user('USD');
    const d = await decision(agent);
    const list = await vars(agent, d.id);
    const income = byKey(list, 'currentMonthlyIncome');
    const growth = byKey(list, 'annualIncomeGrowthRate');
    const expected = byKey(list, 'expectedMonthlyIncomeByOption');
    const cases: Array<[unknown, string]> = [
      [
        { variableId: income.id, status: 'ESTIMATE', value: '-5', expectedVersion: null },
        'assumptions.0.value',
      ],
      [
        { variableId: income.id, status: 'ESTIMATE', value: '1.234', expectedVersion: null },
        'assumptions.0.value',
      ],
      [
        { variableId: income.id, status: 'ESTIMATE', value: 'abc', expectedVersion: null },
        'assumptions.0.value',
      ],
      [
        {
          variableId: growth.id,
          optionId: d.options[0]!.id,
          status: 'ESTIMATE',
          value: '101',
          expectedVersion: null,
        },
        'assumptions.0.value',
      ],
      [
        { variableId: expected.id, status: 'ESTIMATE', value: '10', expectedVersion: null },
        'assumptions.0.optionId',
      ],
      [
        {
          variableId: income.id,
          optionId: d.options[0]!.id,
          status: 'ESTIMATE',
          value: '10',
          expectedVersion: null,
        },
        'assumptions.0.optionId',
      ],
      [
        { variableId: randomUUID(), status: 'ESTIMATE', value: '10', expectedVersion: null },
        'assumptions.0.variableId',
      ],
    ];
    for (const [item, path] of cases) {
      const res = await put(agent, d.id, [item]);
      expect(res.status, JSON.stringify(item)).toBe(422);
      expect(res.body.error.code).toBe('VALIDATION_FAILED');
      expect(res.body.error.fields.map((f: { path: string }) => f.path)).toContain(path);
    }
    expect((await agent.get(`/api/v1/decisions/${d.id}/assumptions`)).body.assumptions).toEqual([]);
  });

  it('is all-or-nothing: one bad item saves nothing', async () => {
    const agent = await user('USD');
    const d = await decision(agent);
    const list = await vars(agent, d.id);
    const good = byKey(list, 'monthlyExpenses');
    const bad = byKey(list, 'currentMonthlyIncome');
    const res = await put(agent, d.id, [
      { variableId: good.id, status: 'ESTIMATE', value: '100', expectedVersion: null },
      { variableId: bad.id, status: 'ESTIMATE', value: '-1', expectedVersion: null },
    ]);
    expect(res.status).toBe(422);
    expect((await agent.get(`/api/v1/decisions/${d.id}/assumptions`)).body.assumptions).toEqual([]);
  });

  it('supports per-option values and ignores values of archived options', async () => {
    const agent = await user('USD');
    const d = await decision(agent);
    const expected = byKey(await vars(agent, d.id), 'expectedMonthlyIncomeByOption');
    const [o1, o2] = d.options;
    const res = await put(agent, d.id, [
      {
        variableId: expected.id,
        optionId: o1!.id,
        status: 'CONFIRMED',
        value: '3000',
        expectedVersion: null,
      },
      { variableId: expected.id, optionId: o2!.id, status: 'ESTIMATE', value: '3600', expectedVersion: null },
    ]);
    expect(res.body.assumptions).toHaveLength(2);
    await agent.delete(`/api/v1/decisions/${d.id}/options/${o2!.id}`);
    const after = (await agent.get(`/api/v1/decisions/${d.id}/assumptions`)).body.assumptions;
    expect(after).toHaveLength(1);
    expect(after[0].optionId).toBe(o1!.id);
  });

  it('rejects an option from another decision', async () => {
    const agent = await user('USD');
    const a = await decision(agent);
    const b = await decision(agent);
    const expected = byKey(await vars(agent, a.id), 'expectedMonthlyIncomeByOption');
    const res = await put(agent, a.id, [
      {
        variableId: expected.id,
        optionId: b.options[0]!.id,
        status: 'ESTIMATE',
        value: '1',
        expectedVersion: null,
      },
    ]);
    expect(res.status).toBe(422);
  });

  it('never silently overwrites: stale or missing expectedVersion conflicts', async () => {
    const agent = await user('USD');
    const d = await decision(agent);
    const v = byKey(await vars(agent, d.id), 'currentMonthlyIncome');
    const first = await put(agent, d.id, [
      { variableId: v.id, status: 'CONFIRMED', value: '100', expectedVersion: null },
    ]);
    expect(first.status).toBe(200);
    // writing as if nothing existed
    const again = await put(agent, d.id, [
      { variableId: v.id, status: 'CONFIRMED', value: '999', expectedVersion: null },
    ]);
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('VERSION_CONFLICT');
    const ok = await put(agent, d.id, [
      { variableId: v.id, status: 'CONFIRMED', value: '150', expectedVersion: 1 },
    ]);
    expect(ok.body.assumptions[0]).toMatchObject({ value: '150', version: 2 });
    const stale = await put(agent, d.id, [
      { variableId: v.id, status: 'CONFIRMED', value: '1', expectedVersion: 1 },
    ]);
    expect(stale.status).toBe(409);
    expect((await agent.get(`/api/v1/decisions/${d.id}/assumptions`)).body.assumptions[0].value).toBe('150');
  });

  it('serialises two simultaneous first writes: exactly one wins', async () => {
    const agent = await user('USD');
    const d = await decision(agent);
    const v = byKey(await vars(agent, d.id), 'monthlyExpenses');
    const item = (value: string) => ({ variableId: v.id, status: 'ESTIMATE', value, expectedVersion: null });
    const [a, b] = await Promise.all([put(agent, d.id, [item('1')]), put(agent, d.id, [item('2')])]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    expect(await t.prisma.decisionAssumption.count({ where: { variableId: v.id } })).toBe(1);
  });

  it('clears a value with the right version only', async () => {
    const agent = await user('USD');
    const d = await decision(agent);
    const v = byKey(await vars(agent, d.id), 'monthlyExpenses');
    const w = await put(agent, d.id, [
      { variableId: v.id, status: 'ESTIMATE', value: '5', expectedVersion: null },
    ]);
    const row = w.body.assumptions[0];
    expect((await agent.delete(`/api/v1/decisions/${d.id}/assumptions/${row.id}?version=9`)).status).toBe(
      409,
    );
    const del = await agent.delete(`/api/v1/decisions/${d.id}/assumptions/${row.id}?version=1`);
    expect(del.status).toBe(200);
    expect(del.body.assumptions).toEqual([]);
    expect((await agent.delete(`/api/v1/decisions/${d.id}/assumptions/${row.id}?version=1`)).status).toBe(
      404,
    );
  });
});

describe('custom variables', () => {
  it('creates, edits and archives a custom variable; data type is immutable', async () => {
    const agent = await user('USD');
    const d = await decision(agent);
    const created = await agent
      .post(`/api/v1/decisions/${d.id}/variables`)
      .send({ label: 'Commute time', dataType: 'INTEGER', unit: 'minutes', minValue: '0', maxValue: '300' });
    expect(created.status).toBe(201);
    const v = byKey(created.body.variables, 'custom_commuteTime');
    expect(v).toMatchObject({ sourceKind: 'USER', group: 'Custom', required: false });
    const dup = await agent
      .post(`/api/v1/decisions/${d.id}/variables`)
      .send({ label: 'Commute time', dataType: 'INTEGER' });
    expect(byKey(dup.body.variables, 'custom_commuteTime_2')).toBeTruthy();
    expect(
      (
        await agent
          .patch(`/api/v1/decisions/${d.id}/variables/${v.id}`)
          .send({ version: 1, dataType: 'TEXT' })
      ).status,
    ).toBe(422);
    const upd = await agent
      .patch(`/api/v1/decisions/${d.id}/variables/${v.id}`)
      .send({ version: 1, label: 'Daily commute', required: true });
    expect(byKey(upd.body.variables, 'custom_commuteTime')).toMatchObject({
      label: 'Daily commute',
      required: true,
      version: 2,
    });
    expect(
      (await agent.patch(`/api/v1/decisions/${d.id}/variables/${v.id}`).send({ version: 1, label: 'x' }))
        .status,
    ).toBe(409);
    expect(
      (
        await agent
          .patch(`/api/v1/decisions/${d.id}/variables/${v.id}`)
          .send({ version: 2, minValue: '10', maxValue: '5' })
      ).status,
    ).toBe(422);
    const gone = await agent.delete(`/api/v1/decisions/${d.id}/variables/${v.id}`);
    expect(gone.body.variables.some((x: VariableDto) => x.id === v.id)).toBe(false);
  });

  it('lets the user edit template-provided variables too', async () => {
    const agent = await user('USD');
    const d = await decision(agent);
    const v = byKey(await vars(agent, d.id), 'monthlyTrainingCost');
    const res = await agent
      .patch(`/api/v1/decisions/${d.id}/variables/${v.id}`)
      .send({ version: v.version, required: true, label: 'Course fees per month' });
    expect(byKey(res.body.variables, 'monthlyTrainingCost')).toMatchObject({
      required: true,
      label: 'Course fees per month',
      sourceKind: 'TEMPLATE_DEFAULT',
    });
  });

  it('sets one currency for every money input', async () => {
    const agent = await user();
    const d = await decision(agent);
    expect(byKey(await vars(agent, d.id), 'currentMonthlyIncome').currencyCode).toBeNull();
    const res = await agent.post(`/api/v1/decisions/${d.id}/currency`).send({ currencyCode: 'GBP' });
    const money = (res.body.variables as VariableDto[]).filter((x) => x.dataType === 'MONEY');
    expect(money.length).toBeGreaterThan(3);
    expect(money.every((x) => x.currencyCode === 'GBP')).toBe(true);
    expect(
      (await agent.post(`/api/v1/decisions/${d.id}/currency`).send({ currencyCode: 'gbp' })).status,
    ).toBe(422);
  });
});

describe('readiness', () => {
  const fill = async (
    agent: Agent,
    d: DecisionDto,
    values: Record<string, string>,
    optionValues: Record<string, string[]> = {},
  ) => {
    const list = await vars(agent, d.id);
    const items: unknown[] = Object.entries(values).map(([key, value]) => ({
      variableId: byKey(list, key).id,
      status: 'CONFIRMED',
      value,
      expectedVersion: null,
    }));
    for (const [key, vs] of Object.entries(optionValues))
      vs.forEach((value, i) =>
        items.push({
          variableId: byKey(list, key).id,
          optionId: d.options[i]!.id,
          status: 'ESTIMATE',
          value,
          expectedVersion: null,
        }),
      );
    const res = await put(agent, d.id, items);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return res.body as AssumptionsWriteResponse;
  };

  it('starts not ready and lists exactly what is missing', async () => {
    const agent = await user('USD');
    const d = await decision(agent);
    const r = await ready(agent, d.id);
    expect(r.ready).toBe(false);
    expect(r.requiredProvided).toBe(0);
    // 4 decision-wide required inputs + expected income for each of the 3 starter options
    expect(r.requiredTotal).toBe(7);
    expect(r.missing.map((m) => m.key)).toEqual(
      expect.arrayContaining([
        'currentMonthlyIncome',
        'monthlyExpenses',
        'currentSavings',
        'projectionHorizonMonths',
      ]),
    );
    // per-option required inputs appear once per option, named
    const perOption = r.missing.filter((m) => m.key === 'expectedMonthlyIncomeByOption');
    expect(perOption.map((m) => m.optionName)).toEqual(d.options.map((o) => o.name));
  });

  it('becomes ready only when every required input is known; unknown blocks', async () => {
    const agent = await user('USD');
    const d = await decision(agent);
    const base = {
      currentMonthlyIncome: '4000',
      monthlyExpenses: '2500',
      currentSavings: '0',
      projectionHorizonMonths: '60',
    };
    const w = await fill(agent, d, base, { expectedMonthlyIncomeByOption: ['4000', '5000', '3000'] });
    expect(w.readiness.ready).toBe(true);
    expect(w.readiness.requiredProvided).toBe(w.readiness.requiredTotal);
    // flipping one required input to unknown makes it not ready, and is not counted as provided
    const list = await vars(agent, d.id);
    const savings = w.assumptions.find((a) => a.variableId === byKey(list, 'currentSavings').id)!;
    const unk = await put(agent, d.id, [
      { variableId: savings.variableId, status: 'UNKNOWN', expectedVersion: savings.version },
    ]);
    expect(unk.body.readiness.ready).toBe(false);
    expect(unk.body.readiness.unknown.map((u: { key: string }) => u.key)).toEqual(['currentSavings']);
    expect(unk.body.readiness.requiredProvided).toBe(w.readiness.requiredTotal - 1);
  });

  it('applies the pinned template’s cross-field rules', async () => {
    const agent = await user('USD');
    const d = await decision(agent);
    const w = await fill(
      agent,
      d,
      {
        currentMonthlyIncome: '1',
        monthlyExpenses: '1',
        currentSavings: '1',
        projectionHorizonMonths: '12',
      },
      // the income gap is per option in career-v1@1.1.0; only the third option has a too-long gap
      { expectedMonthlyIncomeByOption: ['1', '1', '1'], incomeGapMonths: ['0', '0', '24'] },
    );
    expect(w.readiness.ready).toBe(false);
    const issue = w.readiness.issues.find((i) => i.code === 'RULE_gap-within-horizon');
    expect(issue).toMatchObject({
      severity: 'error',
      variableKeys: ['incomeGapMonths', 'projectionHorizonMonths'],
    });
    // the rule is evaluated per option and names the offending one
    expect(issue?.message.startsWith('Retrain before transitioning:')).toBe(true);
    expect(w.readiness.issues.filter((i) => i.code === 'RULE_gap-within-horizon')).toHaveLength(1);
  });

  it('flags money inputs without a currency and requires two options', async () => {
    const agent = await user();
    const d = await decision(agent, { options: ['Only one'] });
    const r = await ready(agent, d.id);
    expect(r.issues.map((i) => i.code)).toEqual(expect.arrayContaining(['CURRENCY_MISSING', 'OPTIONS_MIN']));
  });

  it('purchase: a down payment above the price blocks; missing resale only warns', async () => {
    const agent = await user('USD');
    const d = await decision(agent, { category: 'PURCHASE' });
    const w = await fill(agent, d, { purchasePrice: '10000', downPayment: '12000', ownershipMonths: '48' });
    expect(w.readiness.ready).toBe(false);
    expect(
      w.readiness.issues.some((i) => i.code === 'RULE_down-within-price' && i.severity === 'error'),
    ).toBe(true);
    expect(
      w.readiness.issues.some((i) => i.code === 'OPTIONAL_INPUT_MISSING' && i.severity === 'warning'),
    ).toBe(true);
    const dp = w.assumptions.find((a) => a.value === '12000')!;
    const fixed = await put(agent, d.id, [
      { variableId: dp.variableId, status: 'CONFIRMED', value: '2000', expectedVersion: dp.version },
    ]);
    expect(fixed.body.readiness.ready).toBe(true);
    expect(fixed.body.readiness.issues.some((i: { severity: string }) => i.severity === 'warning')).toBe(
      true,
    );
  });

  it('education rules run per option', async () => {
    const agent = await user('USD');
    const d = await decision(agent, { category: 'EDUCATION' });
    const w = await fill(
      agent,
      d,
      { projectionHorizonMonths: '60', currentMonthlyIncome: '1000' },
      {
        tuitionTotal: ['0', '1000', '2000', '0'],
        monthlyLivingCost: ['1', '1', '1', '1'],
        studyDurationMonths: ['1', '12', '12', '12'],
        scholarshipAmount: ['0', '5000', '0', '0'],
      },
    );
    const sch = w.readiness.issues.filter((i) => i.code === 'RULE_scholarship-within-tuition');
    expect(sch).toHaveLength(1);
    expect(sch[0]!.message.startsWith('Study locally:')).toBe(true);
  });

  it('custom decisions need two options and a criterion', async () => {
    const agent = await user();
    const d = await decision(agent, { category: 'CUSTOM', options: ['A', 'B'] });
    expect((await ready(agent, d.id)).ready).toBe(false);
    await agent.post(`/api/v1/decisions/${d.id}/factors`).send({ name: 'Cost' });
    expect((await ready(agent, d.id)).ready).toBe(true);
  });
});

describe('ownership and state', () => {
  it('returns 404 for every inputs route on someone else’s decision and never changes it', async () => {
    const owner = await user('USD');
    const intruder = await user('USD');
    const d = await decision(owner);
    const v = byKey(await vars(owner, d.id), 'currentMonthlyIncome');
    const w = await put(owner, d.id, [
      { variableId: v.id, status: 'CONFIRMED', value: '100', expectedVersion: null },
    ]);
    const row = w.body.assumptions[0];
    const base = `/api/v1/decisions/${d.id}`;
    const responses = await Promise.all([
      intruder.get(`${base}/variables`),
      intruder.post(`${base}/variables`).send({ label: 'x', dataType: 'TEXT' }),
      intruder.patch(`${base}/variables/${v.id}`).send({ version: 1, label: 'x' }),
      intruder.delete(`${base}/variables/${v.id}`),
      intruder.post(`${base}/currency`).send({ currencyCode: 'JPY' }),
      intruder.get(`${base}/assumptions`),
      put(intruder, d.id, [{ variableId: v.id, status: 'CONFIRMED', value: '1', expectedVersion: 1 }]),
      intruder.delete(`${base}/assumptions/${row.id}?version=1`),
      intruder.get(`${base}/readiness`),
    ]);
    expect(responses.map((r) => r.status)).toEqual(Array(9).fill(404));
    const after = (await owner.get(`${base}/assumptions`)).body.assumptions;
    expect(after[0]).toMatchObject({ value: '100', version: 1 });
    expect(byKey(await vars(owner, d.id), 'currentMonthlyIncome').currencyCode).toBe('USD');
  });

  it('is read-only on archived decisions and hidden once deleted', async () => {
    const agent = await user('USD');
    const d = await decision(agent);
    const v = byKey(await vars(agent, d.id), 'monthlyExpenses');
    await agent.post(`/api/v1/decisions/${d.id}/archive`);
    const res = await put(agent, d.id, [
      { variableId: v.id, status: 'ESTIMATE', value: '1', expectedVersion: null },
    ]);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('DECISION_ARCHIVED');
    expect((await agent.get(`/api/v1/decisions/${d.id}/variables`)).status).toBe(200);
    await agent.delete(`/api/v1/decisions/${d.id}`);
    expect((await agent.get(`/api/v1/decisions/${d.id}/variables`)).status).toBe(404);
  });

  it('pins a template to a decision created before templates existed, once', async () => {
    const agent = await user('USD');
    const d = await decision(agent);
    // Simulate an M03-era decision: no template, no variables.
    await t.prisma.decisionVariable.deleteMany({ where: { decisionSpaceId: d.id } });
    await t.prisma.decisionSpace.update({
      where: { id: d.id },
      data: { templateId: null, templateVersion: null },
    });
    const [a, b] = await Promise.all([vars(agent, d.id), vars(agent, d.id)]);
    expect(a.length).toBeGreaterThan(5);
    expect(b.length).toBe(a.length);
    const after = await t.prisma.decisionSpace.findUniqueOrThrow({ where: { id: d.id } });
    expect([after.templateId, after.templateVersion]).toEqual(['career-v1', '1.1.0']);
    expect(await t.prisma.decisionVariable.count({ where: { decisionSpaceId: d.id } })).toBe(a.length);
  });

  it('records audit events without any input values', async () => {
    const agent = await user('USD');
    const d = await decision(agent);
    const v = byKey(await vars(agent, d.id), 'currentMonthlyIncome');
    await put(agent, d.id, [
      {
        variableId: v.id,
        status: 'CONFIRMED',
        value: '987654.32',
        notes: 'secret-note',
        expectedVersion: null,
      },
    ]);
    const events = await t.prisma.auditEvent.findMany({ where: { resourceId: d.id } });
    expect(events.map((e) => e.action)).toContain('assumptions.updated');
    expect(JSON.stringify(events)).not.toMatch(/987654|secret-note/);
  });

  it('a decision pinned to an unknown template version keeps its variables and gets no newer rules', async () => {
    const agent = await user('USD');
    const d = await decision(agent);
    // Simulate a decision created under an older, since-removed version: rules for an unknown version are simply absent
    await t.prisma.decisionSpace.update({ where: { id: d.id }, data: { templateVersion: '0.0.1' } });
    const r = await ready(agent, d.id);
    expect(r.issues.some((i) => i.code.startsWith('RULE_'))).toBe(false);
    expect((await vars(agent, d.id)).length).toBeGreaterThan(5);
  });
});
