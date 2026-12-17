import type {
  ActionDto,
  DecisionDto,
  OutcomeResponse,
  ReviewDto,
  ScenarioDto,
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
const TODAY = new Date().toISOString().slice(0, 10);

async function career(agent: Agent, opts: { activate?: boolean; calculate?: boolean } = {}) {
  const { activate = true, calculate = true } = opts;
  const d = (await agent.post('/api/v1/decisions').send({ title: 'C', category: 'CAREER' }))
    .body as DecisionDto;
  const vars = new Map(
    ((await agent.get(`${base(d)}/variables`)).body.variables as VariableDto[]).map((v) => [v.key, v]),
  );
  const items: unknown[] = [];
  const put = (key: string, value: string | number, i: number | null = null) =>
    items.push({
      variableId: vars.get(key)!.id,
      optionId: i === null ? null : d.options[i]!.id,
      status: 'ESTIMATE',
      value,
      expectedVersion: null,
    });
  put('currentMonthlyIncome', '3000');
  put('monthlyExpenses', '2000');
  put('currentSavings', '1500');
  put('projectionHorizonMonths', 6);
  [0, 1, 2].forEach((i) => put('expectedMonthlyIncomeByOption', i === 0 ? '3000' : '4000', i));
  expect((await agent.put(`${base(d)}/assumptions`).send({ assumptions: items })).status).toBe(200);
  if (activate) expect((await agent.post(`${base(d)}/activate`)).status).toBe(200);
  if (calculate) expect((await agent.post(`${base(d)}/simulations`).send({})).status).toBe(201);
  return { d, vars };
}
const decide = (agent: Agent, d: DecisionDto, over: object = {}) =>
  agent.put(`${base(d)}/outcome`).send({
    selectedOptionId: d.options[0]!.id,
    rationale: 'Stability matters more right now.',
    confidence: 4,
    decidedAt: TODAY,
    expectedVersion: null,
    ...over,
  });

describe('recording the choice', () => {
  it('is explicit: records option, rationale, self-reported confidence and the projection it was based on', async () => {
    const agent = await user();
    const { d } = await career(agent);
    const res = await decide(agent, d, { reviewAt: '2099-01-01' });
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    const r = res.body as OutcomeResponse;
    expect(r.outcome).toMatchObject({
      selectedOptionId: d.options[0]!.id,
      selectedOptionName: d.options[0]!.name,
      confidence: 4,
      decidedAt: TODAY,
      reviewAt: '2099-01-01',
      version: 1,
    });
    expect(r.outcome!.basis).toMatchObject({ scenarioId: null });
    expect(r.expectation.find((e) => e.metricKey === 'endingCumulativeNetCashFlow')!.value).toBe('6000.00');
    const dec = (await agent.get(base(d))).body as DecisionDto;
    expect(dec).toMatchObject({
      status: 'DECIDED',
      selectedOptionId: d.options[0]!.id,
      reviewAt: '2099-01-01',
    });
  });

  it('refuses a draft, a foreign or archived option, a future date, a review date before the decision and a bad confidence', async () => {
    const agent = await user();
    const draft = await career(agent, { activate: false, calculate: false });
    expect((await decide(agent, draft.d)).body.error.code).toBe('NOT_READY');

    const { d } = await career(agent);
    const other = await career(agent);
    const foreign = await decide(agent, d, { selectedOptionId: other.d.options[0]!.id });
    expect(foreign.status).toBe(422);
    expect(foreign.body.error.fields[0].path).toBe('selectedOptionId');
    expect((await decide(agent, d, { decidedAt: '2999-01-01' })).body.error.fields[0].path).toBe('decidedAt');
    expect((await decide(agent, d, { reviewAt: '2000-01-01' })).body.error.fields[0].path).toBe('reviewAt');
    expect((await decide(agent, d, { confidence: 6 })).status).toBe(422);
    expect((await decide(agent, d, { confidence: 0 })).status).toBe(422);
    expect((await agent.get(base(d))).body.status).toBe('ACTIVE'); // none of the above changed anything
  });

  it('changing a recorded choice needs its version; the decision is DECIDED and its option protected', async () => {
    const agent = await user();
    const { d } = await career(agent);
    await decide(agent, d);
    expect((await decide(agent, d)).status).toBe(409); // expectedVersion null but one exists
    const upd = await decide(agent, d, {
      expectedVersion: 1,
      selectedOptionId: d.options[1]!.id,
      confidence: null,
    });
    expect(upd.status).toBe(200);
    expect(upd.body.outcome).toMatchObject({
      version: 2,
      confidence: null,
      selectedOptionId: d.options[1]!.id,
    });
    expect((await decide(agent, d, { expectedVersion: 1 })).body.error.code).toBe('VERSION_CONFLICT');
    expect((await agent.delete(`${base(d)}/options/${d.options[1]!.id}`)).body.error.code).toBe(
      'OPTION_SELECTED',
    );
  });

  it('reopening keeps the old choice as history and allows a new one', async () => {
    const agent = await user();
    const { d } = await career(agent);
    await decide(agent, d);
    const reopened = await agent.post(`${base(d)}/reopen`).send({});
    expect(reopened.status).toBe(200);
    expect(reopened.body.outcome).toBeNull();
    expect(reopened.body.history).toHaveLength(1);
    expect(reopened.body.history[0].supersededAt).not.toBeNull();
    expect((await agent.get(base(d))).body).toMatchObject({ status: 'ACTIVE', selectedOptionId: null });
    expect((await agent.post(`${base(d)}/reopen`).send({})).status).toBe(409);
    const again = await decide(agent, d, { selectedOptionId: d.options[2]!.id });
    expect(again.body.outcome.version).toBe(1);
    expect(again.body.history).toHaveLength(1);
  });

  it('is read-only on an archived decision and invisible to other users', async () => {
    const agent = await user();
    const { d } = await career(agent);
    const other = await user();
    expect((await decide(other, d)).status).toBe(404);
    expect((await other.get(`${base(d)}/outcome`)).status).toBe(404);
    expect((await other.post(`${base(d)}/reopen`).send({})).status).toBe(404);
    await agent.post(`${base(d)}/archive`);
    expect((await decide(agent, d)).body.error.code).toBe('DECISION_ARCHIVED');
    expect((await agent.get(`${base(d)}/outcome`)).status).toBe(200);
  });

  it('a scenario that is the recorded basis cannot be deleted', async () => {
    const agent = await user();
    const { d } = await career(agent);
    const sc = (await agent.post(`${base(d)}/scenarios`).send({ name: 'Plan' })).body.scenario as ScenarioDto;
    await agent.post(`${base(d)}/scenarios/${sc.id}/simulations`).send({});
    const res = await decide(agent, d, { basisScenarioId: sc.id });
    expect(res.body.outcome.basis.scenarioName).toBe('Plan');
    const del = await agent.delete(`${base(d)}/scenarios/${sc.id}?version=1`);
    expect(del.status).toBe(409);
    expect(del.body.error.code).toBe('SCENARIO_IN_USE');
  });
});

describe('action items', () => {
  it('runs the lifecycle, derives completion time on the server, and checks versions', async () => {
    const agent = await user();
    const { d } = await career(agent);
    const made = await agent
      .post(`${base(d)}/actions`)
      .send({ title: 'Talk to my manager', dueAt: '2099-02-01' });
    expect(made.status).toBe(201);
    const a = made.body as ActionDto;
    expect(a).toMatchObject({ status: 'TODO', completedAt: null, dueAt: '2099-02-01', version: 1 });

    const doing = await agent.patch(`${base(d)}/actions/${a.id}`).send({ version: 1, status: 'IN_PROGRESS' });
    expect(doing.body).toMatchObject({ status: 'IN_PROGRESS', version: 2, completedAt: null });
    const done = await agent
      .patch(`${base(d)}/actions/${a.id}`)
      .send({ version: 2, status: 'DONE', completedAt: '1999-01-01' });
    expect(done.status).toBe(422); // clients cannot set it
    const ok = await agent.patch(`${base(d)}/actions/${a.id}`).send({ version: 2, status: 'DONE' });
    expect(ok.body.completedAt).not.toBeNull();
    expect(
      (await agent.patch(`${base(d)}/actions/${a.id}`).send({ version: 2, title: 'x' })).body.error.code,
    ).toBe('VERSION_CONFLICT');
    const reopened = await agent.patch(`${base(d)}/actions/${a.id}`).send({ version: 3, status: 'TODO' });
    expect(reopened.body).toMatchObject({ status: 'TODO', completedAt: null });

    expect((await agent.post(`${base(d)}/actions`).send({ title: '  ' })).status).toBe(422);
    expect((await agent.delete(`${base(d)}/actions/${a.id}?version=1`)).status).toBe(409);
    expect((await agent.delete(`${base(d)}/actions/${a.id}?version=4`)).status).toBe(204);
    expect((await agent.get(`${base(d)}/actions`)).body.actions).toEqual([]);
  });

  it('belongs to its owner only', async () => {
    const agent = await user();
    const { d } = await career(agent);
    const a = (await agent.post(`${base(d)}/actions`).send({ title: 'Mine' })).body as ActionDto;
    const other = await user();
    expect((await other.get(`${base(d)}/actions`)).status).toBe(404);
    expect(
      (await other.patch(`${base(d)}/actions/${a.id}`).send({ version: 1, title: 'Hacked' })).status,
    ).toBe(404);
    expect((await other.delete(`${base(d)}/actions/${a.id}?version=1`)).status).toBe(404);
    // an action id of another decision is not reachable through this decision
    const second = await career(agent);
    expect(
      (await agent.patch(`${base(second.d)}/actions/${a.id}`).send({ version: 1, title: 'x' })).status,
    ).toBe(404);
  });
});

describe('reviews', () => {
  it('compares actual values with the original projection without touching it, and stays after later edits', async () => {
    const agent = await user();
    const { d, vars } = await career(agent);
    await decide(agent, d);
    const snapshotsBefore = (await agent.get(`${base(d)}/snapshots?limit=100`)).body.snapshots as Array<{
      id: string;
    }>;
    const snapshotDetail = async (id: string) => (await agent.get(`${base(d)}/snapshots/${id}`)).body;
    const original = await snapshotDetail(snapshotsBefore[0]!.id);

    const res = await agent.post(`${base(d)}/reviews`).send({
      narrative: 'Expenses were higher than I planned.',
      lessonsLearned: 'Track spending monthly.',
      actualValues: [{ metricKey: 'endingCumulativeNetCashFlow', actual: '5500.50' }],
    });
    expect(res.status, JSON.stringify(res.body)).toBe(201);
    const r = res.body as ReviewDto;
    expect(r.actualValues[0]).toMatchObject({
      expected: '6000.00',
      actual: '5500.50',
      difference: '-499.50',
    });
    expect(r.outcomeId).not.toBeNull();

    // change the assumptions and recalculate: the review keeps the expectation it was written against
    const row = (await agent.get(`${base(d)}/assumptions`)).body.assumptions.find(
      (a: { variableId: string }) => a.variableId === vars.get('monthlyExpenses')!.id,
    );
    await agent.put(`${base(d)}/assumptions`).send({
      assumptions: [
        {
          variableId: row.variableId,
          optionId: null,
          status: 'ESTIMATE',
          value: '2500',
          expectedVersion: row.version,
        },
      ],
    });
    await agent.post(`${base(d)}/simulations`).send({});
    const list = (await agent.get(`${base(d)}/reviews`)).body.reviews as ReviewDto[];
    expect(list).toHaveLength(1);
    expect(list[0]!.actualValues[0]!.expected).toBe('6000.00');
    expect(await snapshotDetail(snapshotsBefore[0]!.id)).toEqual(original);
    expect((await agent.get(`${base(d)}/outcome`)).body.expectation[0].value).toBeDefined();

    // a second review is a new record, not an edit
    await agent.post(`${base(d)}/reviews`).send({ narrative: 'A year later.', reviewedAt: TODAY });
    expect(((await agent.get(`${base(d)}/reviews`)).body.reviews as ReviewDto[]).length).toBe(2);
    expect((await agent.patch(`${base(d)}/reviews/${r.id}`).send({ narrative: 'x' })).status).toBe(404);
    expect((await agent.delete(`${base(d)}/reviews/${r.id}`)).status).toBe(404);
  });

  it('needs a recorded choice, a known measure and something written', async () => {
    const agent = await user();
    const { d } = await career(agent);
    expect((await agent.post(`${base(d)}/reviews`).send({ narrative: 'Too early' })).body.error.code).toBe(
      'NOT_DECIDED',
    );
    await decide(agent, d);
    expect((await agent.post(`${base(d)}/reviews`).send({})).status).toBe(422);
    const unknown = await agent
      .post(`${base(d)}/reviews`)
      .send({ actualValues: [{ metricKey: 'nope', actual: '1' }] });
    expect(unknown.body.error.fields[0].path).toBe('actualValues.0.metricKey');
    const dup = await agent.post(`${base(d)}/reviews`).send({
      actualValues: [
        { metricKey: 'totalIncome', actual: '1' },
        { metricKey: 'totalIncome', actual: '2' },
      ],
    });
    expect(dup.body.error.fields[0].code).toBe('DUPLICATE');
    expect(
      (await agent.post(`${base(d)}/reviews`).send({ narrative: 'x', reviewedAt: '2999-01-01' })).status,
    ).toBe(422);
    const other = await user();
    expect((await other.get(`${base(d)}/reviews`)).status).toBe(404);
    expect((await other.post(`${base(d)}/reviews`).send({ narrative: 'x' })).status).toBe(404);
  });

  it('survives reopening: reviews stay attached to the choice they were about', async () => {
    const agent = await user();
    const { d } = await career(agent);
    await decide(agent, d);
    const review = (await agent.post(`${base(d)}/reviews`).send({ narrative: 'First look' }))
      .body as ReviewDto;
    await agent.post(`${base(d)}/reopen`).send({});
    const list = (await agent.get(`${base(d)}/reviews`)).body.reviews as ReviewDto[];
    expect(list[0]!.id).toBe(review.id);
    expect(list[0]!.outcomeId).toBe(review.outcomeId);
    expect(
      (await agent.post(`${base(d)}/reviews`).send({ narrative: 'No choice now' })).body.error.code,
    ).toBe('NOT_DECIDED');
  });
});
