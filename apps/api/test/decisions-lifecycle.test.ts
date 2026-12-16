import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DecisionsService } from '../src/modules/decisions/decisions.service';
import { PASSWORD, startTestApp, uniqueEmail, type TestApp } from './support/app';

let t: TestApp;
beforeAll(async () => {
  t = await startTestApp({ DECISION_RETENTION_DAYS: '30' });
});
afterAll(async () => t.close());

async function setup(options: string[] = ['Stay', 'Transition']) {
  const agent = t.agent();
  await agent.post('/api/v1/auth/register').send({ email: uniqueEmail(), password: PASSWORD });
  const res = await agent.post('/api/v1/decisions').send({ title: 'T', category: 'CAREER', options });
  return {
    agent,
    d: res.body as import('@whatif/contracts').DecisionDto,
    url: `/api/v1/decisions/${res.body.id}`,
  };
}

describe('options', () => {
  it('adds, renames, reorders and archives options; names are preserved after reload', async () => {
    const { agent, d, url } = await setup();
    const added = await agent.post(`${url}/options`).send({ name: 'Retrain', description: 'Study first' });
    expect(added.status).toBe(201);
    expect(added.body.options.map((o: { name: string }) => o.name)).toEqual([
      'Stay',
      'Transition',
      'Retrain',
    ]);
    const ids = added.body.options.map((o: { id: string }) => o.id) as string[];
    const reordered = await agent.post(`${url}/options/reorder`).send({ ids: [ids[2], ids[0], ids[1]] });
    expect(reordered.body.options.map((o: { name: string }) => o.name)).toEqual([
      'Retrain',
      'Stay',
      'Transition',
    ]);
    const bad = await agent.post(`${url}/options/reorder`).send({ ids: [ids[0]] });
    expect(bad.status).toBe(409);
    expect(bad.body.error.code).toBe('INVALID_REORDER');
    const archived = await agent.delete(`${url}/options/${ids[2]}`);
    expect(archived.body.options).toHaveLength(2);
    expect((await agent.get(url)).body.options.map((o: { id: string }) => o.id)).not.toContain(ids[2]);
    const row = await t.prisma.decisionOption.findUniqueOrThrow({ where: { id: ids[2]! } });
    expect(row.archivedAt).not.toBeNull();
    expect(d.options).toHaveLength(2);
  });

  it('enforces the option limit', async () => {
    const { agent, url } = await setup(Array.from({ length: 10 }, (_, i) => `O${i}`));
    const res = await agent.post(`${url}/options`).send({ name: 'eleventh' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('LIMIT_REACHED');
  });

  it('refuses to remove the recorded choice and to drop an active decision below two options', async () => {
    const { agent, d, url } = await setup();
    await agent.post(`${url}/activate`);
    const tooFew = await agent.delete(`${url}/options/${d.options[0]!.id}`);
    expect(tooFew.status).toBe(409);
    expect(tooFew.body.error.code).toBe('MIN_OPTIONS');
    await agent.post(`${url}/options`).send({ name: 'Third' });
    await t.prisma.decisionSpace.update({
      where: { id: d.id },
      data: { selectedOptionId: d.options[0]!.id },
    });
    const selected = await agent.delete(`${url}/options/${d.options[0]!.id}`);
    expect(selected.status).toBe(409);
    expect(selected.body.error.code).toBe('OPTION_SELECTED');
  });
});

describe('factors', () => {
  it('adds typed, weighted factors, edits, reorders and deletes them', async () => {
    const { agent, url } = await setup();
    await agent
      .post(`${url}/factors`)
      .send({ name: 'Stability', weight: 8, direction: 'HIGHER_IS_BETTER', factorType: 'QUALITATIVE' });
    const two = await agent
      .post(`${url}/factors`)
      .send({ name: 'Commute minutes', factorType: 'NUMERIC', direction: 'LOWER_IS_BETTER' });
    const [f1, f2] = two.body.factors as Array<{ id: string; weight: number | null; version: number }>;
    expect(f1!.weight).toBe(8);
    expect(f2!.weight).toBeNull();
    const re = await agent.post(`${url}/factors/reorder`).send({ ids: [f2!.id, f1!.id] });
    expect(re.body.factors.map((f: { name: string }) => f.name)).toEqual(['Commute minutes', 'Stability']);
    const edited = await agent.patch(`${url}/factors/${f1!.id}`).send({ version: f1!.version, weight: null });
    expect(edited.body.factors.find((f: { id: string }) => f.id === f1!.id).weight).toBeNull();
    const removed = await agent.delete(`${url}/factors/${f2!.id}`);
    expect(removed.body.factors).toHaveLength(1);
    expect((await agent.delete(`${url}/factors/${f2!.id}`)).status).toBe(404);
  });

  it('rejects out-of-range weights and unknown fields', async () => {
    const { agent, url } = await setup();
    expect((await agent.post(`${url}/factors`).send({ name: 'x', weight: 11 })).status).toBe(422);
    expect((await agent.post(`${url}/factors`).send({ name: 'x', weight: 0 })).status).toBe(422);
    expect((await agent.post(`${url}/factors`).send({ name: 'x', weight: 2.5 })).status).toBe(422);
    expect((await agent.post(`${url}/factors`).send({ name: 'x', score: 9 })).status).toBe(422);
  });
});

describe('lifecycle: draft → active → archived → restored → deleted', () => {
  it('requires two options to activate', async () => {
    const { agent, url } = await setup(['Only one']);
    const res = await agent.post(`${url}/activate`);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('NOT_READY');
    await agent.post(`${url}/options`).send({ name: 'Second' });
    const ok = await agent.post(`${url}/activate`);
    expect(ok.body.status).toBe('ACTIVE');
    expect((await agent.post(`${url}/activate`)).status).toBe(409);
  });

  it('archive hides from the active list, blocks edits, and restore returns the previous status with history intact', async () => {
    const { agent, d, url } = await setup();
    await agent.post(`${url}/activate`);
    await agent.post(`${url}/factors`).send({ name: 'Stability' });
    const archived = await agent.post(`${url}/archive`);
    expect(archived.body.status).toBe('ARCHIVED');
    expect((await agent.get('/api/v1/decisions')).body.items.some((x: { id: string }) => x.id === d.id)).toBe(
      false,
    );
    expect(
      (await agent.get('/api/v1/decisions?view=archived')).body.items.some(
        (x: { id: string }) => x.id === d.id,
      ),
    ).toBe(true);
    const blocked = await agent.post(`${url}/options`).send({ name: 'nope' });
    expect(blocked.status).toBe(409);
    expect(blocked.body.error.code).toBe('DECISION_ARCHIVED');
    expect((await agent.patch(url).send({ version: archived.body.version, title: 'x' })).status).toBe(409);
    expect((await agent.post(`${url}/archive`)).status).toBe(409);
    const restored = await agent.post(`${url}/restore`);
    expect(restored.body).toMatchObject({ status: 'ACTIVE', archivedAt: null });
    expect(restored.body.options).toHaveLength(2);
    expect(restored.body.factors).toHaveLength(1);
    expect((await agent.post(`${url}/restore`)).status).toBe(409);
  });

  it('soft delete hides it, can be recovered, and is purged only after the retention window', async () => {
    const { agent, d, url } = await setup();
    expect((await agent.delete(url)).status).toBe(204);
    expect((await agent.get(url)).status).toBe(404);
    expect(
      (await agent.get('/api/v1/decisions?view=deleted')).body.items.map((x: { id: string }) => x.id),
    ).toContain(d.id);
    expect((await agent.post(`${url}/restore`)).body.status).toBe('DRAFT');
    expect((await agent.get(url)).status).toBe(200);

    await agent.delete(url);
    const svc = t.app.get(DecisionsService);
    await svc.purgeDeleted(new Date());
    expect(await t.prisma.decisionSpace.findUnique({ where: { id: d.id } })).not.toBeNull();
    await svc.purgeDeleted(new Date(Date.now() + 31 * 86_400_000));
    expect(await t.prisma.decisionSpace.findUnique({ where: { id: d.id } })).toBeNull();
    expect(await t.prisma.decisionOption.count({ where: { decisionSpaceId: d.id } })).toBe(0);
  });

  it('purging a deleted account removes its decisions, options and factors; audit events carry no titles', async () => {
    const { agent, d, url } = await setup();
    await agent.post(`${url}/factors`).send({ name: 'Stability' });
    const events = await t.prisma.auditEvent.findMany({ where: { resourceId: d.id } });
    expect(events.map((e) => e.action)).toContain('decision.created');
    expect(JSON.stringify(events)).not.toContain('"T"');
    expect((await agent.delete('/api/v1/users/me').send({ password: PASSWORD })).status).toBe(204);
    const { UsersService } = await import('../src/modules/users/users.service');
    await t.app.get(UsersService).purgeDeletedAccounts(new Date(Date.now() + 31 * 86_400_000));
    expect(await t.prisma.decisionSpace.count({ where: { id: d.id } })).toBe(0);
    expect(await t.prisma.decisionOption.count({ where: { decisionSpaceId: d.id } })).toBe(0);
    expect(await t.prisma.decisionFactor.count({ where: { decisionSpaceId: d.id } })).toBe(0);
  });
});
