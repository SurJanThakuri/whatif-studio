import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PASSWORD, startTestApp, uniqueEmail, type TestApp } from './support/app';

let t: TestApp;
beforeAll(async () => {
  t = await startTestApp();
});
afterAll(async () => t.close());

async function user() {
  const agent = t.agent();
  const email = uniqueEmail();
  const res = await agent.post('/api/v1/auth/register').send({ email, password: PASSWORD });
  return { agent, id: res.body.user.id as string };
}
type Agent = Awaited<ReturnType<typeof user>>['agent'];

async function newDecision(agent: Agent, body: Record<string, unknown> = {}) {
  const res = await agent.post('/api/v1/decisions').send({
    title: 'Should I change careers?',
    category: 'CAREER',
    options: ['Stay', 'Transition'],
    ...body,
  });
  expect(res.status).toBe(201);
  return res.body as import('@whatif/contracts').DecisionDto;
}

describe('create, read and list', () => {
  it('creates a draft with ordered starter options and reloads it identically', async () => {
    const { agent } = await user();
    const d = await newDecision(agent, {
      description: 'Compare staying with moving.',
      targetDecisionDate: '2027-03-01',
    });
    expect(d).toMatchObject({
      status: 'DRAFT',
      category: 'CAREER',
      version: 1,
      targetDecisionDate: '2027-03-01',
      templateId: 'career-v1',
      templateVersion: '1.0.0',
    });
    expect(d.options.map((o) => [o.name, o.sortOrder])).toEqual([
      ['Stay', 0],
      ['Transition', 1],
    ]);
    const again = await agent.get(`/api/v1/decisions/${d.id}`);
    expect(again.body).toEqual(d);
  });

  it('allows duplicate titles', async () => {
    const { agent } = await user();
    const a = await newDecision(agent, { title: 'Same title' });
    const b = await newDecision(agent, { title: 'Same title' });
    expect(a.id).not.toBe(b.id);
  });

  it('validates title, category, option names and limits with field errors', async () => {
    const { agent } = await user();
    const res = await agent.post('/api/v1/decisions').send({ title: '   ', category: 'NOPE', options: [''] });
    expect(res.status).toBe(422);
    const paths = res.body.error.fields.map((f: { path: string }) => f.path);
    expect(paths).toEqual(expect.arrayContaining(['title', 'category', 'options.0']));
    expect(
      (await agent.post('/api/v1/decisions').send({ title: 'x'.repeat(121), category: 'CUSTOM' })).status,
    ).toBe(422);
    expect(
      (
        await agent
          .post('/api/v1/decisions')
          .send({ title: 'ok', category: 'CUSTOM', ownerUserId: randomUUID() })
      ).status,
    ).toBe(422);
  });

  it('lists only my decisions, newest first, with cursor pagination and no duplicates', async () => {
    const { agent } = await user();
    const other = await user();
    await newDecision(other.agent, { title: 'not mine' });
    const ids: string[] = [];
    for (let i = 0; i < 5; i++) ids.push((await newDecision(agent, { title: `D${i}` })).id);
    const p1 = await agent.get('/api/v1/decisions?limit=2');
    expect(p1.body.items).toHaveLength(2);
    expect(p1.body.nextCursor).toBeTruthy();
    const p2 = await agent.get(`/api/v1/decisions?limit=2&cursor=${p1.body.nextCursor}`);
    const p3 = await agent.get(`/api/v1/decisions?limit=2&cursor=${p2.body.nextCursor}`);
    const seen = [...p1.body.items, ...p2.body.items, ...p3.body.items].map((d: { id: string }) => d.id);
    expect(seen).toEqual([...ids].reverse());
    expect(p3.body.nextCursor).toBeNull();
    expect(p1.body.items[0].optionCount).toBe(2);
    expect((await agent.get('/api/v1/decisions?cursor=garbage')).status).toBe(400);
  });
});

describe('cross-user isolation (IDOR)', () => {
  it('another user gets 404 for every decision, option and factor route', async () => {
    const owner = await user();
    const intruder = await user();
    const d = await newDecision(owner.agent);
    const factor = (await owner.agent.post(`/api/v1/decisions/${d.id}/factors`).send({ name: 'Stability' }))
      .body.factors[0];
    const base = `/api/v1/decisions/${d.id}`;
    const optionId = d.options[0]!.id;
    const calls: Array<[string, string, object?]> = [
      ['get', base],
      ['patch', base, { version: 1, title: 'hijack' }],
      ['post', `${base}/activate`],
      ['post', `${base}/archive`],
      ['post', `${base}/restore`],
      ['delete', base],
      ['post', `${base}/options`, { name: 'x' }],
      ['post', `${base}/options/reorder`, { ids: [optionId] }],
      ['patch', `${base}/options/${optionId}`, { version: 1, name: 'x' }],
      ['delete', `${base}/options/${optionId}`],
      ['post', `${base}/factors`, { name: 'x' }],
      ['post', `${base}/factors/reorder`, { ids: [factor.id] }],
      ['patch', `${base}/factors/${factor.id}`, { version: 1, name: 'x' }],
      ['delete', `${base}/factors/${factor.id}`],
    ];
    for (const [method, path, body] of calls) {
      const req = (
        intruder.agent as unknown as Record<
          string,
          (p: string) => {
            send: (b?: object) => Promise<{ status: number; body: { error?: { code: string } } }>;
          }
        >
      )[method]!(path);
      const res = await req.send(body);
      expect(res.status, `${method.toUpperCase()} ${path}`).toBe(404);
      expect(res.body.error?.code).toBe('NOT_FOUND');
    }
    const intact = (await owner.agent.get(base)).body;
    expect(intact).toMatchObject({ title: 'Should I change careers?', status: 'DRAFT', version: 1 });
    expect(intact.options).toHaveLength(2);
    expect(intact.factors).toHaveLength(1);
    const theirs = await intruder.agent.get('/api/v1/decisions');
    expect(theirs.body.items).toHaveLength(0);
  });

  it('cannot reach an option through a different decision of mine', async () => {
    const { agent } = await user();
    const a = await newDecision(agent);
    const b = await newDecision(agent);
    const res = await agent
      .patch(`/api/v1/decisions/${b.id}/options/${a.options[0]!.id}`)
      .send({ version: 1, name: 'x' });
    expect(res.status).toBe(404);
    expect((await agent.get(`/api/v1/decisions/${a.id}`)).body.options[0].name).toBe('Stay');
  });

  it('rejects malformed ids and requires a session', async () => {
    const { agent } = await user();
    expect((await agent.get('/api/v1/decisions/not-a-uuid')).status).toBe(400);
    expect((await t.agent().get('/api/v1/decisions')).status).toBe(401);
  });
});

describe('optimistic concurrency', () => {
  it('rejects a stale version and keeps the other tab’s change', async () => {
    const { agent } = await user();
    const d = await newDecision(agent);
    const first = await agent.patch(`/api/v1/decisions/${d.id}`).send({ version: 1, title: 'Tab A' });
    expect(first.status).toBe(200);
    expect(first.body.version).toBe(2);
    const stale = await agent.patch(`/api/v1/decisions/${d.id}`).send({ version: 1, title: 'Tab B' });
    expect(stale.status).toBe(409);
    expect(stale.body.error.code).toBe('VERSION_CONFLICT');
    expect((await agent.get(`/api/v1/decisions/${d.id}`)).body.title).toBe('Tab A');
  });

  it('two simultaneous edits with the same version succeed exactly once', async () => {
    const { agent } = await user();
    const d = await newDecision(agent);
    const results = await Promise.all(
      ['one', 'two'].map((title) => agent.patch(`/api/v1/decisions/${d.id}`).send({ version: 1, title })),
    );
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
  });

  it('applies the same rule to options and factors', async () => {
    const { agent } = await user();
    const d = await newDecision(agent);
    const optId = d.options[0]!.id;
    expect(
      (await agent.patch(`/api/v1/decisions/${d.id}/options/${optId}`).send({ version: 1, name: 'A' }))
        .status,
    ).toBe(200);
    const stale = await agent
      .patch(`/api/v1/decisions/${d.id}/options/${optId}`)
      .send({ version: 1, name: 'B' });
    expect(stale.status).toBe(409);
    const withFactor = await agent
      .post(`/api/v1/decisions/${d.id}/factors`)
      .send({ name: 'Learning', weight: 7 });
    const fId = withFactor.body.factors[0].id;
    expect(
      (await agent.patch(`/api/v1/decisions/${d.id}/factors/${fId}`).send({ version: 1, weight: 9 })).status,
    ).toBe(200);
    expect(
      (await agent.patch(`/api/v1/decisions/${d.id}/factors/${fId}`).send({ version: 1, weight: 2 })).status,
    ).toBe(409);
  });
});
