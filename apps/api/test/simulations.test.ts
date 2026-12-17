import type {
  DecisionDto,
  SimulationRunDto,
  SnapshotDto,
  SnapshotListDto,
  VariableDto,
} from '@whatif/contracts';
import { hashInput } from '@whatif/decision-engine';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PASSWORD, startTestApp, uniqueEmail, type TestApp } from './support/app';

let t: TestApp;
beforeAll(async () => {
  t = await startTestApp();
});
afterAll(async () => t.close());

async function user(currency = 'USD') {
  const agent = t.agent();
  const res = await agent.post('/api/v1/auth/register').send({ email: uniqueEmail(), password: PASSWORD });
  await t.prisma.user.update({ where: { id: res.body.user.id }, data: { preferredCurrency: currency } });
  return agent;
}
type Agent = Awaited<ReturnType<typeof user>>;

const create = async (agent: Agent, category: string, options?: string[]) => {
  const res = await agent
    .post('/api/v1/decisions')
    .send({ title: 'D', category, ...(options ? { options } : {}) });
  expect(res.status).toBe(201);
  return res.body as DecisionDto;
};
const varsOf = async (agent: Agent, id: string) =>
  new Map(
    ((await agent.get(`/api/v1/decisions/${id}/variables`)).body.variables as VariableDto[]).map((v) => [
      v.key,
      v,
    ]),
  );

type Value = string | number | { value: string | number; status?: string };
/** Writes assumptions by variable key; `perOption` maps key → one value per option, in option order. */
async function fill(
  agent: Agent,
  d: DecisionDto,
  values: Record<string, Value>,
  perOption: Record<string, Array<string | number | null>> = {},
) {
  const vars = await varsOf(agent, d.id);
  const items: unknown[] = [];
  const one = (key: string, v: Value, optionId: string | null) => {
    const variable = vars.get(key);
    if (!variable) throw new Error(`no variable ${key}`);
    const status = typeof v === 'object' ? (v.status ?? 'ESTIMATE') : 'ESTIMATE';
    const value = typeof v === 'object' ? v.value : v;
    items.push({ variableId: variable.id, optionId, status, value, expectedVersion: null });
  };
  for (const [k, v] of Object.entries(values)) one(k, v, null);
  for (const [k, list] of Object.entries(perOption))
    list.forEach((v, i) => {
      if (v !== null) one(k, v, d.options[i]!.id);
    });
  const res = await agent.put(`/api/v1/decisions/${d.id}/assumptions`).send({ assumptions: items });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return res.body;
}
const simulate = (agent: Agent, id: string) => agent.post(`/api/v1/decisions/${id}/simulations`).send({});

const CAREER = {
  currentMonthlyIncome: '3000',
  monthlyExpenses: '2000',
  currentSavings: '1500',
  projectionHorizonMonths: 6,
};
async function readyCareer(agent: Agent, options?: string[]) {
  const d = await create(agent, 'CAREER', options);
  await fill(agent, d, CAREER, {
    expectedMonthlyIncomeByOption: options ? options.map(() => '4000') : ['3000', '4000', '4000'],
    // Only the "Retrain" option has a transition
    transitionDurationMonths: [null, null, 2],
    incomeGapMonths: [null, null, 1],
    incomeDuringGap: [null, null, '500'],
    oneTimeTrainingCost: [null, null, '1000'],
    monthlyTrainingCost: [null, null, '200'],
  });
  return d;
}

describe('running a calculation', () => {
  it('career: one immutable snapshot per option with hand-checkable numbers', async () => {
    const agent = await user();
    const d = await readyCareer(agent);
    const res = await simulate(agent, d.id);
    expect(res.status).toBe(201);
    const run = res.body as SimulationRunDto;
    expect(run.snapshots).toHaveLength(3);
    const byName = Object.fromEntries(run.snapshots.map((s) => [s.optionName, s]));

    // Stay in current role: no transition; 3000 income − 2000 expenses for 6 months
    const stay = byName['Stay in current role']!;
    expect(stay.result).toMatchObject({
      endingCumulativeNetCashFlow: '6000.00',
      breakEvenMonth: 0,
      totalIncome: '18000.00',
    });
    // Retrain: identical to the engine's golden scenario (income 500, 3000, then 4000 …)
    const retrain = byName['Retrain before transitioning']!;
    expect(retrain.result).toMatchObject({
      totalIncome: '19500.00',
      transitionCosts: '1400.00',
      endingCumulativeNetCashFlow: '6100.00',
      breakEvenMonth: 3,
      runway: { lowestBalance: '-1200.00', firstNegativeMonth: 1 },
    });
    // Change job: expected 4000 from month 1, no transition
    expect(byName['Change job or career']!.result).toMatchObject({ endingCumulativeNetCashFlow: '12000.00' });

    for (const s of run.snapshots) {
      expect(s).toMatchObject({
        modelId: 'career-cashflow',
        modelVersion: '1',
        engineVersion: '1.0.0',
        templateId: 'career-v1',
        templateVersion: '1.1.0',
        currency: 'USD',
        status: 'SUCCEEDED',
      });
      expect(s.explanation.formulas.length).toBeGreaterThan(2);
      expect(s.units).toMatchObject({ money: 'USD', period: 'month' });
      // the stored hash is the hash of the stored input
      expect(s.inputHash).toBe(hashInput(s.input));
      expect(s.warnings.map((w) => w.code)).toContain('NOMINAL_PRE_TAX');
    }
  });

  it('stores the exact validated input and returns the same record when read back', async () => {
    const agent = await user();
    const d = await readyCareer(agent);
    const run = (await simulate(agent, d.id)).body as SimulationRunDto;
    const snap = run.snapshots.find((s) => s.optionName === 'Retrain before transitioning')!;
    expect(snap.input).toEqual({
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
      annualIncomeGrowthRate: null,
      currentSavings: '1500',
    });
    const again = await agent.get(`/api/v1/decisions/${d.id}/snapshots/${snap.id}`);
    expect(again.body).toEqual(snap);
    const list = (await agent.get(`/api/v1/decisions/${d.id}/snapshots`)).body as SnapshotListDto;
    expect(list.snapshots).toHaveLength(3);
    expect(list.snapshots[0]).not.toHaveProperty('result');
    const byRun = (await agent.get(`/api/v1/decisions/${d.id}/snapshots?runId=${run.runId}`))
      .body as SnapshotListDto;
    expect(byRun.snapshots).toHaveLength(3);
  });

  it('recalculating creates new snapshots and leaves the old ones exactly as they were', async () => {
    const agent = await user();
    const d = await readyCareer(agent);
    const first = (await simulate(agent, d.id)).body as SimulationRunDto;
    const vars = await varsOf(agent, d.id);
    const current = (await agent.get(`/api/v1/decisions/${d.id}/assumptions`)).body.assumptions.find(
      (a: { variableId: string }) => a.variableId === vars.get('monthlyExpenses')!.id,
    );
    await agent.put(`/api/v1/decisions/${d.id}/assumptions`).send({
      assumptions: [
        {
          variableId: current.variableId,
          status: 'CONFIRMED',
          value: '2500',
          expectedVersion: current.version,
        },
      ],
    });
    const second = (await simulate(agent, d.id)).body as SimulationRunDto;
    expect(second.runId).not.toBe(first.runId);
    expect(second.snapshots.map((s) => s.id).some((id) => first.snapshots.some((f) => f.id === id))).toBe(
      false,
    );
    const stayNew = second.snapshots.find((s) => s.optionName === 'Stay in current role')!;
    expect(stayNew.result).toMatchObject({ endingCumulativeNetCashFlow: '3000.00' }); // 500 × 6
    // old snapshot untouched and still readable with its original numbers
    const stayOld = (
      await agent.get(
        `/api/v1/decisions/${d.id}/snapshots/${first.snapshots.find((s) => s.optionName === 'Stay in current role')!.id}`,
      )
    ).body as SnapshotDto;
    expect(stayOld.result).toMatchObject({ endingCumulativeNetCashFlow: '6000.00' });
    expect(stayOld.inputHash).not.toBe(stayNew.inputHash);
    expect((await agent.get(`/api/v1/decisions/${d.id}/snapshots`)).body.snapshots).toHaveLength(6);
  });

  it('identical inputs give identical hashes and results across runs', async () => {
    const agent = await user();
    const d = await readyCareer(agent);
    const a = (await simulate(agent, d.id)).body as SimulationRunDto;
    const b = (await simulate(agent, d.id)).body as SimulationRunDto;
    a.snapshots.forEach((s, i) => {
      expect(b.snapshots[i]!.inputHash).toBe(s.inputHash);
      expect(b.snapshots[i]!.result).toEqual(s.result);
    });
  });

  it('the database rejects any update of a snapshot', async () => {
    const agent = await user();
    const d = await readyCareer(agent);
    const run = (await simulate(agent, d.id)).body as SimulationRunDto;
    await expect(
      t.prisma.scenarioSnapshot.update({ where: { id: run.snapshots[0]!.id }, data: { currency: 'EUR' } }),
    ).rejects.toThrow(/immutable/);
    await expect(
      t.prisma.$executeRawUnsafe(
        `UPDATE scenario_snapshots SET result_json = '{}'::jsonb WHERE id = '${run.snapshots[0]!.id}'`,
      ),
    ).rejects.toThrow(/immutable/);
    const still = (await agent.get(`/api/v1/decisions/${d.id}/snapshots/${run.snapshots[0]!.id}`)).body;
    expect(still.currency).toBe('USD');
  });

  it('archiving or renaming an option does not touch earlier snapshots', async () => {
    const agent = await user();
    const d = await readyCareer(agent);
    const run = (await simulate(agent, d.id)).body as SimulationRunDto;
    await agent.delete(`/api/v1/decisions/${d.id}/options/${d.options[0]!.id}`);
    const snap = (await agent.get(`/api/v1/decisions/${d.id}/snapshots/${run.snapshots[0]!.id}`))
      .body as SnapshotDto;
    expect(snap).toEqual(run.snapshots[0]);
  });
});

describe('what blocks a calculation', () => {
  it('is refused with NOT_READY until required inputs exist, and nothing is stored', async () => {
    const agent = await user();
    const d = await create(agent, 'CAREER');
    const res = await simulate(agent, d.id);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('NOT_READY');
    expect(res.body.error.message).toMatch(/required inputs? (is|are) missing/);
    expect(await t.prisma.scenarioSnapshot.count({ where: { decisionSpaceId: d.id } })).toBe(0);
  });

  it('a required input marked unknown blocks; an optional one marked unknown is left out with a warning', async () => {
    const agent = await user();
    const d = await readyCareer(agent);
    const vars = await varsOf(agent, d.id);
    const rows = (await agent.get(`/api/v1/decisions/${d.id}/assumptions`)).body.assumptions as Array<{
      variableId: string;
      optionId: string | null;
      version: number;
    }>;
    const row = (key: string, optionId: string | null = null) =>
      rows.find((r) => r.variableId === vars.get(key)!.id && r.optionId === optionId)!;

    // optional: the one-time cost of the Retrain option becomes unknown
    const retrainId = d.options[2]!.id;
    const unk = row('oneTimeTrainingCost', retrainId);
    await agent.put(`/api/v1/decisions/${d.id}/assumptions`).send({
      assumptions: [
        {
          variableId: unk.variableId,
          optionId: retrainId,
          status: 'UNKNOWN',
          expectedVersion: unk.version,
        },
      ],
    });
    const ok = (await simulate(agent, d.id)).body as SimulationRunDto;
    const retrain = ok.snapshots.find((s) => s.optionName === 'Retrain before transitioning')!;
    expect(retrain.warnings.find((w) => w.code === 'OPTIONAL_MARKED_UNKNOWN')?.message).toMatch(/one-time/i);
    expect((retrain.input as Record<string, unknown>).oneTimeTransitionCost).toBeNull();
    expect(retrain.result).toMatchObject({ transitionCosts: '400.00' }); // recurring only: unknown is not zero-filled into a "known" 1000, it is left out

    // required: current income unknown
    const income = row('currentMonthlyIncome');
    await agent.put(`/api/v1/decisions/${d.id}/assumptions`).send({
      assumptions: [{ variableId: income.variableId, status: 'UNKNOWN', expectedVersion: income.version }],
    });
    const blocked = await simulate(agent, d.id);
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.code).toBe('NOT_READY');
  });

  it('reports engine-level input problems as field errors naming the option, storing nothing', async () => {
    const agent = await user();
    const d = await create(agent, 'CAREER');
    // a gap without stating income during the gap is rejected by the model
    await fill(agent, d, CAREER, {
      expectedMonthlyIncomeByOption: ['1', '1', '1'],
      incomeGapMonths: [null, null, 2],
    });
    const res = await simulate(agent, d.id);
    expect(res.status).toBe(422);
    expect(
      res.body.error.fields.some((f: { path: string }) => f.path.startsWith('Retrain before transitioning:')),
    ).toBe(true);
    expect(await t.prisma.scenarioSnapshot.count({ where: { decisionSpaceId: d.id } })).toBe(0);
  });

  it('rejects mixed currencies instead of converting', async () => {
    const agent = await user();
    const d = await readyCareer(agent);
    const vars = await varsOf(agent, d.id);
    const v = vars.get('monthlyExpenses')!;
    await agent
      .patch(`/api/v1/decisions/${d.id}/variables/${v.id}`)
      .send({ version: v.version, currencyCode: 'EUR' });
    const readiness = (await agent.get(`/api/v1/decisions/${d.id}/readiness`)).body;
    expect(readiness.issues.map((i: { code: string }) => i.code)).toContain('CURRENCY_MIXED');
    const res = await simulate(agent, d.id);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('NOT_READY');
  });

  it('custom decisions have no numeric model yet and say so', async () => {
    const agent = await user();
    const d = await create(agent, 'CUSTOM', ['A', 'B']);
    await agent.post(`/api/v1/decisions/${d.id}/factors`).send({ name: 'Cost' });
    const res = await simulate(agent, d.id);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('NO_MODEL');
  });

  it('is refused on archived decisions', async () => {
    const agent = await user();
    const d = await readyCareer(agent);
    await agent.post(`/api/v1/decisions/${d.id}/archive`);
    expect((await simulate(agent, d.id)).body.error.code).toBe('DECISION_ARCHIVED');
  });
});

describe('purchase and education', () => {
  it('purchase: one snapshot with the loan schedule and total costs', async () => {
    const agent = await user();
    const d = await create(agent, 'PURCHASE');
    await fill(agent, d, {
      purchasePrice: '10000',
      ownershipMonths: 12,
      downPayment: '0',
      annualInterestRate: '6',
      loanTermMonths: 12,
      alternativeMonthlyCost: '900',
    });
    const res = await simulate(agent, d.id);
    expect(res.status).toBe(201);
    const run = res.body as SimulationRunDto;
    expect(run.snapshots).toHaveLength(1);
    const s = run.snapshots[0]!;
    expect(s).toMatchObject({ optionId: null, modelId: 'purchase-cost', templateVersion: '1.0.0' });
    const result = s.result as {
      loan: { monthlyPayment: string; totalInterestFullTerm: string };
      paths: Array<{ key: string; totalCost: string }>;
    };
    expect(result.loan).toMatchObject({ monthlyPayment: '860.66', totalInterestFullTerm: '327.96' });
    expect(result.paths.map((p) => [p.key, p.totalCost])).toEqual([
      ['OUTRIGHT', '10000.00'],
      ['FINANCED', '10327.96'],
      ['ALTERNATIVE', '10800.00'],
    ]);
    expect(s.warnings.map((w) => w.code)).toContain('RESALE_NOT_PROVIDED');
  });

  it('education: per-option results with distinct cash requirement and economic cost', async () => {
    const agent = await user();
    const d = await create(agent, 'EDUCATION');
    expect(d.templateVersion).toBe('1.1.0');
    expect(d.options.map((o) => o.name)).toEqual([
      'Continue working',
      'Study locally',
      'Study abroad',
      'Work while studying',
    ]);
    await fill(
      agent,
      d,
      { projectionHorizonMonths: 24, currentMonthlyIncome: '3000' },
      {
        studyDurationMonths: [0, 12, 12, 12],
        tuitionTotal: ['0', '12000', '12000', '12000'],
        monthlyLivingCost: ['0', '1000', '1000', '1000'],
        oneTimeFees: [null, '300', '300', null],
        relocationCost: [null, null, '200', null],
        scholarshipAmount: [null, '2000', '2000', null],
        incomeDuringStudy: [null, null, '1000', '1000'],
        postStudyMonthlyIncome: [null, '5000', '5000', '5000'],
        fundingAvailable: [null, null, null, null],
      },
    );
    const run = (await simulate(agent, d.id)).body as SimulationRunDto;
    expect(run.snapshots).toHaveLength(4);
    const by = Object.fromEntries(
      run.snapshots.map((s) => [s.optionName, s.result as Record<string, string>]),
    );
    expect(by['Continue working']).toMatchObject({ totalEconomicCost: '0.00', netCashRequirement: '0.00' });
    // study abroad = the engine's golden scenario
    expect(by['Study abroad']).toMatchObject({
      totalEconomicCost: '34500.00',
      netCashRequirement: '10500.00',
    });
  });
});

describe('isolation and integrity', () => {
  it('another user gets 404 for every simulation route and the owner’s data is unchanged', async () => {
    const owner = await user();
    const intruder = await user();
    const d = await readyCareer(owner);
    const run = (await simulate(owner, d.id)).body as SimulationRunDto;
    const base = `/api/v1/decisions/${d.id}`;
    const results = await Promise.all([
      simulate(intruder, d.id),
      intruder.get(`${base}/snapshots`),
      intruder.get(`${base}/snapshots/${run.snapshots[0]!.id}`),
    ]);
    expect(results.map((r) => r.status)).toEqual([404, 404, 404]);
    expect(await t.prisma.scenarioSnapshot.count({ where: { decisionSpaceId: d.id } })).toBe(3);
    // a snapshot of one decision cannot be read through another decision of the same owner
    const other = await readyCareer(owner);
    expect((await owner.get(`/api/v1/decisions/${other.id}/snapshots/${run.snapshots[0]!.id}`)).status).toBe(
      404,
    );
  });

  it('reads inputs and writes snapshots in one repeatable-read transaction (the guarantee behind consistent snapshots)', async () => {
    const agent = await user();
    const d = await readyCareer(agent);
    const calls: unknown[] = [];
    const original = t.prisma.$transaction.bind(t.prisma);
    (t.prisma as unknown as { $transaction: unknown }).$transaction = (fn: unknown, opts?: unknown) => {
      calls.push(opts);
      return (original as (f: unknown, o?: unknown) => unknown)(fn, opts);
    };
    try {
      expect((await simulate(agent, d.id)).status).toBe(201);
    } finally {
      (t.prisma as unknown as { $transaction: unknown }).$transaction = original;
    }
    expect(calls).toContainEqual({ isolationLevel: 'RepeatableRead' });
  });

  it('stress: concurrent edits and calculations never yield a snapshot with mixed old/new values', async () => {
    const agent = await user();
    const d = await readyCareer(agent);
    const vars = await varsOf(agent, d.id);
    const exp = vars.get('monthlyExpenses')!;
    const sav = vars.get('currentSavings')!;
    const rows = (await agent.get(`/api/v1/decisions/${d.id}/assumptions`)).body.assumptions as Array<{
      variableId: string;
      version: number;
    }>;
    let vExp = rows.find((r) => r.variableId === exp.id)!.version;
    let vSav = rows.find((r) => r.variableId === sav.id)!.version;

    const sims: Promise<{ status: number; body: SimulationRunDto }>[] = [];
    const edits: Promise<unknown>[] = [];
    // Each edit moves expenses and savings together to the same number; a consistent snapshot has them equal.
    for (let i = 0; i < 8; i += 1) {
      const n = String(1000 + i * 100);
      const res = await agent.put(`/api/v1/decisions/${d.id}/assumptions`).send({
        assumptions: [
          { variableId: exp.id, status: 'ESTIMATE', value: n, expectedVersion: vExp },
          { variableId: sav.id, status: 'ESTIMATE', value: n, expectedVersion: vSav },
        ],
      });
      expect(res.status).toBe(200);
      vExp += 1;
      vSav += 1;
      sims.push(simulate(agent, d.id) as unknown as Promise<{ status: number; body: SimulationRunDto }>);
    }
    // and now race: edits and simulations at the same time
    for (let i = 0; i < 6; i += 1) {
      const n = String(5000 + i * 100);
      edits.push(
        agent.put(`/api/v1/decisions/${d.id}/assumptions`).send({
          assumptions: [
            { variableId: exp.id, status: 'ESTIMATE', value: n, expectedVersion: vExp + i },
            { variableId: sav.id, status: 'ESTIMATE', value: n, expectedVersion: vSav + i },
          ],
        }),
      );
      sims.push(simulate(agent, d.id) as unknown as Promise<{ status: number; body: SimulationRunDto }>);
    }
    await Promise.all(edits);
    const done = await Promise.all(sims);
    let checked = 0;
    for (const r of done) {
      expect([201, 409]).toContain(r.status);
      if (r.status !== 201) continue;
      for (const s of r.body.snapshots) {
        const input = s.input as { monthlyExpenses: string; currentSavings: string };
        expect(Number(input.monthlyExpenses)).toBe(Number(input.currentSavings));
        checked += 1;
      }
    }
    expect(checked).toBeGreaterThanOrEqual(24);
  });

  it('audit records the run with counts only, never inputs or results', async () => {
    const agent = await user();
    const d = await readyCareer(agent);
    await simulate(agent, d.id);
    const events = await t.prisma.auditEvent.findMany({
      where: { resourceId: d.id, action: 'simulation.run' },
    });
    expect(events).toHaveLength(1);
    const text = JSON.stringify(events);
    expect(text).not.toMatch(/4000|3000|2000|1500/);
    expect(events[0]!.metadata).toMatchObject({ snapshots: 3 });
  });

  it('purging a decision removes its snapshots', async () => {
    const agent = await user();
    const d = await readyCareer(agent);
    await simulate(agent, d.id);
    await t.prisma.decisionSpace.delete({ where: { id: d.id } });
    expect(await t.prisma.scenarioSnapshot.count({ where: { decisionSpaceId: d.id } })).toBe(0);
  });
});

describe('calculation throttle', () => {
  it('limits calculations per user per minute with Retry-After, without affecting other users or reads', async () => {
    const limited = await startTestApp({ COMPUTE_RATE_LIMIT_PER_MIN: '3' });
    try {
      const reg = async () => {
        const a = limited.agent();
        await a.post('/api/v1/auth/register').send({ email: uniqueEmail(), password: PASSWORD });
        return a;
      };
      const a = await reg();
      const d = (await a.post('/api/v1/decisions').send({ title: 'T', category: 'CAREER' })).body;
      const codes: number[] = [];
      for (let i = 0; i < 5; i++)
        codes.push((await a.post(`/api/v1/decisions/${d.id}/simulations`).send({})).status);
      // not ready (409) still counts as an attempt; the 4th and 5th are refused before any work
      expect(codes.slice(3)).toEqual([429, 429]);
      expect(codes.slice(0, 3).every((c) => c !== 429)).toBe(true);
      const blocked = await a.post(`/api/v1/decisions/${d.id}/simulations`).send({});
      expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
      expect((await a.get(`/api/v1/decisions/${d.id}/results`)).status).toBe(200);
      const b = await reg();
      const e = (await b.post('/api/v1/decisions').send({ title: 'T', category: 'CAREER' })).body;
      expect((await b.post(`/api/v1/decisions/${e.id}/simulations`).send({})).status).not.toBe(429);
    } finally {
      await limited.close();
    }
  });
});
