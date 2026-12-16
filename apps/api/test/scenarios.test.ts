import type {
  AssumptionDto,
  DecisionDto,
  ResetResultDto,
  ResultsStateDto,
  ScenarioDto,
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
const scen = (d: { id: string }, s?: { id: string }) => `${base(d)}/scenarios${s ? `/${s.id}` : ''}`;

/** A ready career decision (3 options) whose baseline income is 3000. */
async function readyCareer(agent: Agent) {
  const created = await agent.post('/api/v1/decisions').send({ title: 'Career', category: 'CAREER' });
  const d = created.body as DecisionDto;
  const vars = new Map(
    ((await agent.get(`${base(d)}/variables`)).body.variables as VariableDto[]).map((v) => [v.key, v]),
  );
  const items: unknown[] = [];
  const put = (key: string, value: string | number, optionIndex: number | null = null) =>
    items.push({
      variableId: vars.get(key)!.id,
      optionId: optionIndex === null ? null : d.options[optionIndex]!.id,
      status: 'ESTIMATE',
      value,
      expectedVersion: null,
    });
  put('currentMonthlyIncome', '3000');
  put('monthlyExpenses', '2000');
  put('currentSavings', '1500');
  put('projectionHorizonMonths', 6);
  [0, 1, 2].forEach((i) => put('expectedMonthlyIncomeByOption', i === 0 ? '3000' : '4000', i));
  put('transitionDurationMonths', 2, 2);
  put('incomeGapMonths', 1, 2);
  put('incomeDuringGap', '500', 2);
  put('oneTimeTrainingCost', '1000', 2);
  put('monthlyTrainingCost', '200', 2);
  const res = await agent.put(`${base(d)}/assumptions`).send({ assumptions: items });
  expect(res.status, JSON.stringify(res.body)).toBe(200);
  return { d, vars };
}

const mk = async (agent: Agent, d: DecisionDto, name: string) => {
  const res = await agent.post(scen(d)).send({ name });
  expect(res.status, JSON.stringify(res.body)).toBe(201);
  return res.body.scenario as ScenarioDto;
};

/** Override (or change an existing override of) one value in a scenario. */
async function override(
  agent: Agent,
  d: DecisionDto,
  s: ScenarioDto,
  variableId: string,
  value: string | number | null,
  opts: { optionId?: string | null; expectedVersion?: number | null; status?: string } = {},
) {
  return agent.put(`${scen(d, s)}/assumptions`).send({
    assumptions: [
      {
        variableId,
        optionId: opts.optionId ?? null,
        status: opts.status ?? (value === null ? 'UNKNOWN' : 'ESTIMATE'),
        ...(value === null ? {} : { value }),
        expectedVersion: opts.expectedVersion ?? null,
      },
    ],
  });
}
const mine = (rows: AssumptionDto[], s: ScenarioDto) => rows.filter((r) => r.scenarioId === s.id);
const results = async (agent: Agent, d: DecisionDto, s?: ScenarioDto) =>
  (await agent.get(s ? `${scen(d, s)}/results` : `${base(d)}/results`)).body as ResultsStateDto;
const incomeOf = (run: SimulationRunDto, optionName: string) =>
  (run.snapshots.find((x) => x.optionName === optionName)!.result as { totalIncome: string }).totalIncome;

describe('scenario lifecycle', () => {
  it('creates, lists, renames with version checks, and enforces the active limit', async () => {
    const agent = await user();
    const { d } = await readyCareer(agent);
    const a = await mk(agent, d, 'Optimistic');
    expect(a).toMatchObject({ name: 'Optimistic', status: 'ACTIVE', overrideCount: 0, version: 1 });

    const renamed = await agent.patch(scen(d, a)).send({ version: 1, name: 'Best case' });
    expect(renamed.status).toBe(200);
    expect(renamed.body.scenario).toMatchObject({ name: 'Best case', version: 2 });

    const stale = await agent.patch(scen(d, a)).send({ version: 1, name: 'Again' });
    expect(stale.status).toBe(409);
    expect(stale.body.error.code).toBe('VERSION_CONFLICT');

    const bad = await agent.post(scen(d)).send({ name: '   ' });
    expect(bad.status).toBe(422);

    const list = await agent.get(scen(d));
    expect(list.body.scenarios.map((s: ScenarioDto) => s.name)).toEqual(['Best case']);

    for (let i = 0; i < 19; i += 1) await mk(agent, d, `S${i}`);
    const over = await agent.post(scen(d)).send({ name: 'One too many' });
    expect(over.status).toBe(409);
    expect(over.body.error.code).toBe('LIMIT_REACHED');
  });

  it('another user gets 404 for every scenario route', async () => {
    const owner = await user();
    const { d } = await readyCareer(owner);
    const s = await mk(owner, d, 'Private');
    const other = await user();
    expect((await other.get(scen(d))).status).toBe(404);
    expect((await other.get(scen(d, s))).status).toBe(404);
    expect((await other.patch(scen(d, s)).send({ version: 1, name: 'x' })).status).toBe(404);
    expect((await other.get(`${scen(d, s)}/assumptions`)).status).toBe(404);
    expect((await other.post(`${scen(d, s)}/simulations`).send({})).status).toBe(404);
    expect((await other.get(`${scen(d, s)}/results`)).status).toBe(404);
    expect((await other.delete(`${scen(d, s)}?version=1`)).status).toBe(404);
  });

  it('a scenario id of a different decision is 404, not a leak', async () => {
    const agent = await user();
    const one = await readyCareer(agent);
    const two = await readyCareer(agent);
    const s = await mk(agent, one.d, 'Mine');
    expect((await agent.get(scen(two.d, s))).status).toBe(404);
    expect((await agent.post(`${scen(two.d, s)}/simulations`).send({})).status).toBe(404);
  });
});

describe('baseline and overrides', () => {
  it('editing scenario A never changes B or the baseline', async () => {
    const agent = await user();
    const { d, vars } = await readyCareer(agent);
    const a = await mk(agent, d, 'A');
    const b = await mk(agent, d, 'B');
    const income = vars.get('expectedMonthlyIncomeByOption')!;
    const stayId = d.options[0]!.id;
    expect((await override(agent, d, a, income.id, '5000', { optionId: stayId })).status).toBe(200);

    const rowsB = (await agent.get(`${scen(d, b)}/assumptions`)).body.assumptions as AssumptionDto[];
    expect(mine(rowsB, a)).toHaveLength(0);
    const baseline = (await agent.get(`${base(d)}/assumptions`)).body.assumptions as AssumptionDto[];
    expect(baseline.every((r) => r.scenarioId === null)).toBe(true);
    expect(baseline.find((r) => r.variableId === income.id && r.optionId === stayId)!.value).toBe('3000');

    const runA = (await agent.post(`${scen(d, a)}/simulations`).send({})).body as SimulationRunDto;
    const runB = (await agent.post(`${scen(d, b)}/simulations`).send({})).body as SimulationRunDto;
    const runBase = (await agent.post(`${base(d)}/simulations`).send({})).body as SimulationRunDto;
    expect(incomeOf(runA, 'Stay in current role')).toBe('30000.00'); // 5000 × 6
    expect(incomeOf(runB, 'Stay in current role')).toBe('18000.00');
    expect(incomeOf(runBase, 'Stay in current role')).toBe('18000.00');
    expect(runA.snapshots.every((s) => s.scenarioId === a.id && s.scenarioName === 'A')).toBe(true);
    expect(runBase.snapshots.every((s) => s.scenarioId === null)).toBe(true);
  });

  it('values a scenario does not override follow later baseline edits', async () => {
    const agent = await user();
    const { d, vars } = await readyCareer(agent);
    const a = await mk(agent, d, 'A');
    const exp = vars.get('monthlyExpenses')!;
    const row = (await agent.get(`${base(d)}/assumptions`)).body.assumptions.find(
      (r: AssumptionDto) => r.variableId === exp.id,
    ) as AssumptionDto;
    const edit = await agent.put(`${base(d)}/assumptions`).send({
      assumptions: [
        {
          variableId: exp.id,
          optionId: null,
          status: 'ESTIMATE',
          value: '2500',
          expectedVersion: row.version,
        },
      ],
    });
    expect(edit.status).toBe(200);
    const run = (await agent.post(`${scen(d, a)}/simulations`).send({})).body as SimulationRunDto;
    const stay = run.snapshots.find((s) => s.optionName === 'Stay in current role')!;
    expect((stay.result as { totalExpenses: string }).totalExpenses).toBe('15000.00');
  });

  it('an override to UNKNOWN blocks that scenario only', async () => {
    const agent = await user();
    const { d, vars } = await readyCareer(agent);
    const a = await mk(agent, d, 'Unsure');
    const res = await override(agent, d, a, vars.get('currentMonthlyIncome')!.id, null);
    expect(res.status).toBe(200);
    expect(res.body.readiness.ready).toBe(false);
    expect((await agent.get(`${base(d)}/readiness`)).body.ready).toBe(true);
    const sim = await agent.post(`${scen(d, a)}/simulations`).send({});
    expect(sim.status).toBe(409);
    expect(sim.body.error.code).toBe('NOT_READY');
    expect((await agent.post(`${base(d)}/simulations`).send({})).status).toBe(201);
  });

  it('reverting an override returns the value to the baseline, with version checking', async () => {
    const agent = await user();
    const { d, vars } = await readyCareer(agent);
    const a = await mk(agent, d, 'A');
    const income = vars.get('currentMonthlyIncome')!;
    const put = await override(agent, d, a, income.id, '5000');
    const row = mine(put.body.assumptions, a)[0]!;
    expect(
      (await agent.delete(`${scen(d, a)}/assumptions/${row.id}?version=${row.version + 1}`)).status,
    ).toBe(409);
    const del = await agent.delete(`${scen(d, a)}/assumptions/${row.id}?version=${row.version}`);
    expect(del.status).toBe(200);
    expect(mine(del.body.assumptions, a)).toHaveLength(0);
    // the baseline row is not reachable through a scenario route
    const baseRow = (del.body.assumptions as AssumptionDto[]).find((r) => r.scenarioId === null)!;
    expect(
      (await agent.delete(`${scen(d, a)}/assumptions/${baseRow.id}?version=${baseRow.version}`)).status,
    ).toBe(404);
  });

  it('overriding the same value twice needs the current version (no silent overwrite)', async () => {
    const agent = await user();
    const { d, vars } = await readyCareer(agent);
    const a = await mk(agent, d, 'A');
    const income = vars.get('currentMonthlyIncome')!;
    expect((await override(agent, d, a, income.id, '5000')).status).toBe(200);
    const again = await override(agent, d, a, income.id, '6000');
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('VERSION_CONFLICT');
  });
});

describe('duplicate', () => {
  it('copies current overrides into a distinct scenario that then evolves independently', async () => {
    const agent = await user();
    const { d, vars } = await readyCareer(agent);
    const a = await mk(agent, d, 'Plan A');
    const income = vars.get('currentMonthlyIncome')!;
    await override(agent, d, a, income.id, '5000');
    await agent.post(`${scen(d, a)}/simulations`).send({});

    const res = await agent.post(`${scen(d, a)}/duplicate`).send({});
    expect(res.status).toBe(201);
    const copy = res.body.scenario as ScenarioDto;
    expect(copy.id).not.toBe(a.id);
    expect(copy).toMatchObject({ name: 'Plan A (copy)', overrideCount: 1, copiedFromScenarioId: a.id });

    // no calculation identity is copied
    expect((await results(agent, d, copy)).latest).toBeNull();
    expect(await t.prisma.scenarioSnapshot.count({ where: { scenarioId: copy.id } })).toBe(0);

    const copyRows = mine((await agent.get(`${scen(d, copy)}/assumptions`)).body.assumptions, copy);
    expect(copyRows).toHaveLength(1);
    expect(copyRows[0]!.id).not.toBe(
      mine((await agent.get(`${scen(d, a)}/assumptions`)).body.assumptions, a)[0]!.id,
    );
    expect(copyRows[0]!.value).toBe('5000');

    // change the copy; the source keeps its value
    await override(agent, d, copy, income.id, '7000', { expectedVersion: copyRows[0]!.version });
    const srcRows = mine((await agent.get(`${scen(d, a)}/assumptions`)).body.assumptions, a);
    expect(srcRows[0]!.value).toBe('5000');
  });
});

describe('reset', () => {
  async function withTwoOverrides() {
    const agent = await user();
    const { d, vars } = await readyCareer(agent);
    const a = await mk(agent, d, 'A');
    await override(agent, d, a, vars.get('currentMonthlyIncome')!.id, '5000');
    await override(agent, d, a, vars.get('monthlyExpenses')!.id, '1800');
    const fresh = (await agent.get(scen(d, a))).body.scenario as ScenarioDto;
    return { agent, d, vars, a: fresh };
  }

  it('dry run states exactly what would be replaced and changes nothing', async () => {
    const { agent, d, a } = await withTwoOverrides();
    expect(a.overrideCount).toBe(2);
    const res = await agent
      .post(`${scen(d, a)}/reset`)
      .send({ version: a.version, source: { type: 'BASELINE' }, dryRun: true });
    expect(res.status).toBe(200);
    const body = res.body as ResetResultDto;
    expect(body.dryRun).toBe(true);
    expect(body.replaced.map((r) => [r.variableLabel, r.value]).sort()).toEqual(
      expect.arrayContaining([expect.arrayContaining([expect.any(String), '5000'])]),
    );
    expect(body.replaced).toHaveLength(2);
    expect(body.overridesAfter).toBe(0);
    const after = (await agent.get(scen(d, a))).body.scenario as ScenarioDto;
    expect(after).toMatchObject({ overrideCount: 2, version: a.version });
  });

  it('reset to baseline removes every override and bumps the scenario version', async () => {
    const { agent, d, a } = await withTwoOverrides();
    const res = await agent
      .post(`${scen(d, a)}/reset`)
      .send({ version: a.version, source: { type: 'BASELINE' } });
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ dryRun: false, overridesAfter: 0 });
    expect(res.body.replaced).toHaveLength(2);
    expect(res.body.scenario).toMatchObject({ overrideCount: 0, version: a.version + 1 });
    const again = await agent
      .post(`${scen(d, a)}/reset`)
      .send({ version: a.version, source: { type: 'BASELINE' } });
    expect(again.status).toBe(409);
  });

  it('reset to another scenario copies its overrides over this one', async () => {
    const { agent, d, vars, a } = await withTwoOverrides();
    const b = await mk(agent, d, 'B');
    await override(agent, d, b, vars.get('currentSavings')!.id, '9000');
    const res = await agent
      .post(`${scen(d, a)}/reset`)
      .send({ version: a.version, source: { type: 'SCENARIO', scenarioId: b.id } });
    expect(res.status).toBe(200);
    expect(res.body.replaced).toHaveLength(2);
    expect(res.body.scenario.overrideCount).toBe(1);
    const rows = mine((await agent.get(`${scen(d, a)}/assumptions`)).body.assumptions, a);
    expect(rows.map((r) => r.value)).toEqual(['9000']);
    // B is untouched
    expect((await agent.get(scen(d, b))).body.scenario.overrideCount).toBe(1);
    const self = await agent
      .post(`${scen(d, a)}/reset`)
      .send({ version: a.version + 1, source: { type: 'SCENARIO', scenarioId: a.id } });
    expect(self.status).toBe(409);
  });
});

describe('archive, restore and delete', () => {
  it('an archived scenario is read-only until restored', async () => {
    const agent = await user();
    const { d, vars } = await readyCareer(agent);
    const a = await mk(agent, d, 'A');
    const arch = await agent.post(`${scen(d, a)}/archive`).send({ version: a.version });
    expect(arch.status).toBe(200);
    expect(arch.body.scenario.status).toBe('ARCHIVED');
    const v = arch.body.scenario.version as number;

    const write = await override(agent, d, a, vars.get('currentMonthlyIncome')!.id, '5000');
    expect(write.status).toBe(409);
    expect(write.body.error.code).toBe('SCENARIO_ARCHIVED');
    expect((await agent.post(`${scen(d, a)}/simulations`).send({})).body.error.code).toBe(
      'SCENARIO_ARCHIVED',
    );
    expect((await agent.patch(scen(d, a)).send({ version: v, name: 'x' })).body.error.code).toBe(
      'SCENARIO_ARCHIVED',
    );
    expect((await agent.get(`${scen(d, a)}/assumptions`)).status).toBe(200);

    const back = await agent.post(`${scen(d, a)}/restore`).send({ version: v });
    expect(back.body.scenario).toMatchObject({ status: 'ACTIVE', version: v + 1 });
    expect((await override(agent, d, a, vars.get('currentMonthlyIncome')!.id, '5000')).status).toBe(200);
  });

  it('deleting removes the scenario, its overrides and its snapshots, never the baseline', async () => {
    const agent = await user();
    const { d, vars } = await readyCareer(agent);
    const a = await mk(agent, d, 'Doomed');
    await override(agent, d, a, vars.get('currentMonthlyIncome')!.id, '5000');
    await agent.post(`${scen(d, a)}/simulations`).send({});
    await agent.post(`${base(d)}/simulations`).send({});
    expect(await t.prisma.scenarioSnapshot.count({ where: { scenarioId: a.id } })).toBe(3);

    expect((await agent.delete(`${scen(d, a)}?version=99`)).status).toBe(409);
    expect((await agent.delete(`${scen(d, a)}?version=${a.version}`)).status).toBe(204);
    expect((await agent.get(scen(d, a))).status).toBe(404);
    expect(await t.prisma.decisionAssumption.count({ where: { scenarioId: a.id } })).toBe(0);
    expect(await t.prisma.scenarioSnapshot.count({ where: { scenarioId: a.id } })).toBe(0);
    expect(
      await t.prisma.scenarioSnapshot.count({ where: { decisionSpaceId: d.id, scenarioId: null } }),
    ).toBe(3);
    expect(
      ((await agent.get(`${base(d)}/assumptions`)).body.assumptions as AssumptionDto[]).length,
    ).toBeGreaterThan(5);
  });
});

describe('stale results', () => {
  it('never calculated → no result and not stale', async () => {
    const agent = await user();
    const { d } = await readyCareer(agent);
    expect(await results(agent, d)).toMatchObject({ latest: null, stale: false, staleReason: null });
  });

  it('is current after calculating and out of date after the inputs change', async () => {
    const agent = await user();
    const { d, vars } = await readyCareer(agent);
    const a = await mk(agent, d, 'A');
    await agent.post(`${scen(d, a)}/simulations`).send({});
    const fresh = await results(agent, d, a);
    expect(fresh).toMatchObject({ stale: false, staleReason: null, scenarioName: 'A' });
    expect(fresh.latest!.snapshots).toHaveLength(3);

    // editing the scenario makes ITS result stale
    const put = await override(agent, d, a, vars.get('currentMonthlyIncome')!.id, '5000');
    expect(put.status).toBe(200);
    expect(await results(agent, d, a)).toMatchObject({ stale: true, staleReason: 'INPUTS_CHANGED' });
    // …and the baseline (never calculated) is unaffected
    expect(await results(agent, d)).toMatchObject({ latest: null, stale: false });

    // recalculating makes it current again
    await agent.post(`${scen(d, a)}/simulations`).send({});
    expect(await results(agent, d, a)).toMatchObject({ stale: false });
  });

  it('a baseline edit stales every scenario that inherits the value, but not one that overrides it', async () => {
    const agent = await user();
    const { d, vars } = await readyCareer(agent);
    const inherits = await mk(agent, d, 'Inherits');
    const overrides = await mk(agent, d, 'Overrides');
    const exp = vars.get('monthlyExpenses')!;
    await override(agent, d, overrides, exp.id, '1800');
    for (const s of [inherits, overrides]) await agent.post(`${scen(d, s)}/simulations`).send({});

    const row = (await agent.get(`${base(d)}/assumptions`)).body.assumptions.find(
      (r: AssumptionDto) => r.variableId === exp.id && r.scenarioId === null,
    ) as AssumptionDto;
    await agent.put(`${base(d)}/assumptions`).send({
      assumptions: [
        {
          variableId: exp.id,
          optionId: null,
          status: 'ESTIMATE',
          value: '2600',
          expectedVersion: row.version,
        },
      ],
    });
    expect((await results(agent, d, inherits)).stale).toBe(true);
    expect((await results(agent, d, overrides)).stale).toBe(false);
  });

  it('a failed recalculation stores nothing and keeps the previous result, labelled out of date', async () => {
    const agent = await user();
    const { d, vars } = await readyCareer(agent);
    const first = (await agent.post(`${base(d)}/simulations`).send({})).body as SimulationRunDto;
    const income = vars.get('currentMonthlyIncome')!;
    const row = (await agent.get(`${base(d)}/assumptions`)).body.assumptions.find(
      (r: AssumptionDto) => r.variableId === income.id,
    ) as AssumptionDto;
    await agent.put(`${base(d)}/assumptions`).send({
      assumptions: [
        { variableId: income.id, optionId: null, status: 'UNKNOWN', expectedVersion: row.version },
      ],
    });
    const before = await t.prisma.scenarioSnapshot.count({ where: { decisionSpaceId: d.id } });
    expect((await agent.post(`${base(d)}/simulations`).send({})).status).toBe(409);
    expect(await t.prisma.scenarioSnapshot.count({ where: { decisionSpaceId: d.id } })).toBe(before);

    const state = await results(agent, d);
    expect(state).toMatchObject({ stale: true, staleReason: 'INPUTS_INCOMPLETE' });
    expect(state.latest!.runId).toBe(first.runId);
    expect(state.latest!.snapshots.map((s) => s.id).sort()).toEqual(first.snapshots.map((s) => s.id).sort());
  });

  it('a scenario calculation uses one consistent input version', async () => {
    const agent = await user();
    const { d, vars } = await readyCareer(agent);
    const a = await mk(agent, d, 'A');
    const income = vars.get('currentMonthlyIncome')!;
    await override(agent, d, a, income.id, '5000');
    const run = (await agent.post(`${scen(d, a)}/simulations`).send({})).body as SimulationRunDto;
    // every snapshot of the run saw the same override
    const stored = await t.prisma.scenarioSnapshot.findMany({ where: { runId: run.runId } });
    expect(stored).toHaveLength(3);
    for (const s of stored) expect(JSON.stringify(s.inputPayload)).toContain('5000');
    expect(new Set(stored.map((s) => s.scenarioId))).toEqual(new Set([a.id]));
  });
});
