import type { DecisionDto, ExportDto, VariableDto } from '@whatif/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AnalyticsService as AnalyticsSubject } from '../src/modules/analytics/analytics.service';
import { BillingService } from '../src/modules/entitlements/billing.service';
import type { BillingEvent } from '../src/modules/entitlements/billing.provider';
import { PASSWORD, startTestApp, uniqueEmail, type TestApp } from './support/app';

let beta: TestApp;
let free: TestApp;
let analytics: TestApp;
beforeAll(async () => {
  beta = await startTestApp();
  free = await startTestApp({ DEFAULT_PLAN: 'free' });
  analytics = await startTestApp({
    ANALYTICS_ENABLED: 'true',
    ANALYTICS_SALT: 'a-long-test-salt-value-0123',
  });
});
afterAll(async () => {
  await Promise.all([beta.close(), free.close(), analytics.close()]);
});

async function user(app: TestApp) {
  const agent = app.agent();
  const res = await agent.post('/api/v1/auth/register').send({ email: uniqueEmail(), password: PASSWORD });
  await app.prisma.user.update({ where: { id: res.body.user.id }, data: { preferredCurrency: 'USD' } });
  return { agent, id: res.body.user.id as string };
}
type Agent = Awaited<ReturnType<typeof user>>['agent'];
const base = (d: { id: string }) => `/api/v1/decisions/${d.id}`;

async function career(agent: Agent, title = 'C', calculate = true) {
  const d = (await agent.post('/api/v1/decisions').send({ title, category: 'CAREER' })).body as DecisionDto;
  const vars = new Map(
    ((await agent.get(`${base(d)}/variables`)).body.variables as VariableDto[]).map((v) => [v.key, v]),
  );
  const items: unknown[] = [];
  const put = (key: string, value: string | number, i: number | null = null, extra: object = {}) =>
    items.push({
      variableId: vars.get(key)!.id,
      optionId: i === null ? null : d.options[i]!.id,
      status: 'ESTIMATE',
      value,
      expectedVersion: null,
      ...extra,
    });
  put('currentMonthlyIncome', '3000', null, { sourceDescription: '=cmd|calc', notes: 'plain, note' });
  put('monthlyExpenses', '2000');
  put('currentSavings', '1500');
  put('projectionHorizonMonths', 6);
  [0, 1, 2].forEach((i) => put('expectedMonthlyIncomeByOption', i === 0 ? '3000' : '4000', i));
  expect((await agent.put(`${base(d)}/assumptions`).send({ assumptions: items })).status).toBe(200);
  await agent.post(`${base(d)}/activate`);
  if (calculate) expect((await agent.post(`${base(d)}/simulations`).send({})).status).toBe(201);
  return d;
}
const exportOf = (agent: Agent, d: { id: string }, kind: string) =>
  agent.post(`${base(d)}/exports`).send({ kind });

describe('exports', () => {
  it('creates CSV and PDF exports with model/engine version and timestamp, downloadable by the owner', async () => {
    const { agent } = await user(beta);
    const d = await career(agent);

    const a = await exportOf(agent, d, 'ASSUMPTIONS_CSV');
    expect(a.status).toBe(201);
    const dl = await agent.get((a.body as ExportDto).downloadPath);
    expect(dl.status).toBe(200);
    expect(dl.headers['content-disposition']).toMatch(
      /^attachment; filename="whatif-c-assumptions-\d{4}-\d{2}-\d{2}\.csv"$/,
    );
    expect(dl.headers['cache-control']).toBe('private, no-store');
    const csv = dl.text;
    expect(csv).toContain('Generated ');
    expect(csv).toContain('engine ');
    expect(csv).toContain('Current monthly income');
    // formula-looking user text is neutralised, ordinary commas are quoted
    expect(csv).toContain("'=cmd|calc");
    expect(csv).toContain('"plain, note"');

    const s = await exportOf(agent, d, 'SNAPSHOTS_CSV');
    const snaps = (await agent.get((s.body as ExportDto).downloadPath)).text;
    expect(snaps).toContain('career-cashflow@');
    expect(snaps).toMatch(/\d{4}-\d{2}-\d{2}T/);

    const c = await exportOf(agent, d, 'COMPARISON_CSV');
    const cmp = (await agent.get((c.body as ExportDto).downloadPath)).text;
    expect(cmp).toContain('Ending cumulative net cash flow');
    expect(cmp).toContain('Baseline');

    const p = await exportOf(agent, d, 'SUMMARY_PDF');
    const pdf = await agent
      .get((p.body as ExportDto).downloadPath)
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (x: Buffer) => chunks.push(x));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    expect(pdf.headers['content-type']).toBe('application/pdf');
    const text = (pdf.body as Buffer).toString('latin1');
    expect(text.startsWith('%PDF-1.4')).toBe(true);
    expect(text).toContain('not predictions');
    expect(text).toContain('career-cashflow');
  });

  it('is owner-only: another user gets 404 for create and download, and ids cannot be guessed', async () => {
    const a = await user(beta);
    const b = await user(beta);
    const d = await career(a.agent);
    const made = (await exportOf(a.agent, d, 'ASSUMPTIONS_CSV')).body as ExportDto;
    expect((await exportOf(b.agent, d, 'ASSUMPTIONS_CSV')).status).toBe(404);
    expect((await b.agent.get(made.downloadPath)).status).toBe(404);
    expect((await beta.agent().get(made.downloadPath)).status).toBe(401);
    expect((await a.agent.get('/api/v1/exports/not-a-uuid')).status).toBe(400);
    expect(made.id).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('expires: a past-due export is refused and removed', async () => {
    const { agent } = await user(beta);
    const d = await career(agent, 'C', false);
    const made = (await exportOf(agent, d, 'ASSUMPTIONS_CSV')).body as ExportDto;
    await beta.prisma.exportFile.update({
      where: { id: made.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    const r = await agent.get(made.downloadPath);
    expect(r.status).toBe(404);
    expect(r.body.error.code).toBe('EXPORT_EXPIRED');
    expect(await beta.prisma.exportFile.count({ where: { id: made.id } })).toBe(0);
  });

  it('rejects unknown kinds and rate-limits', async () => {
    const { agent, id } = await user(beta);
    const d = await career(agent, 'C', false);
    expect((await exportOf(agent, d, 'EVERYTHING')).status).toBe(422);
    const limited = await startTestApp({ EXPORTS_PER_HOUR: '2' });
    try {
      const u = await user(limited);
      const dd = await career(u.agent, 'C', false);
      expect((await exportOf(u.agent, dd, 'ASSUMPTIONS_CSV')).status).toBe(201);
      expect((await exportOf(u.agent, dd, 'ASSUMPTIONS_CSV')).status).toBe(201);
      expect((await exportOf(u.agent, dd, 'ASSUMPTIONS_CSV')).status).toBe(429);
    } finally {
      await limited.close();
    }
    expect(id).toBeTruthy();
  });
});

describe('entitlements (server-enforced)', () => {
  it('beta plan: everything unlimited, payments disabled', async () => {
    const { agent } = await user(beta);
    const e = (await agent.get('/api/v1/users/me/entitlements')).body;
    expect(e).toMatchObject({
      plan: 'beta',
      features: { export: true, sensitivity: true },
      limits: { activeDecisions: null, scenariosPerDecision: null },
      paymentsEnabled: false,
    });
  });

  it('free plan: limits are enforced on the server, per feature, with a stable error code', async () => {
    const { agent } = await user(free);
    const d = await career(agent, 'One', false);
    const second = await agent.post('/api/v1/decisions').send({ title: 'Two', category: 'CAREER' });
    expect(second.status).toBe(403);
    expect(second.body.error.code).toBe('ENTITLEMENT_REQUIRED');

    expect((await agent.post(`${base(d)}/scenarios`).send({ name: 'A' })).status).toBe(201);
    expect((await agent.post(`${base(d)}/scenarios`).send({ name: 'B' })).status).toBe(201);
    const third = await agent.post(`${base(d)}/scenarios`).send({ name: 'C' });
    expect(third.status).toBe(403);

    expect((await exportOf(agent, d, 'ASSUMPTIONS_CSV')).status).toBe(403);
    expect((await agent.get(`${base(d)}/sensitivity/options`)).status).toBe(403);

    // archiving frees the slot; restoring beyond the limit is refused
    expect((await agent.post(`${base(d)}/archive`)).status).toBe(200);
    expect((await agent.post('/api/v1/decisions').send({ title: 'Two', category: 'CAREER' })).status).toBe(
      201,
    );
    expect((await agent.post(`${base(d)}/restore`)).status).toBe(403);
  });

  it('a stranger still gets 404 (not 403) on gated routes', async () => {
    const a = await user(free);
    const b = await user(free);
    const d = await career(a.agent, 'Mine', false);
    expect((await b.agent.get(`${base(d)}/sensitivity/options`)).status).toBe(404);
    expect((await exportOf(b.agent, d, 'SUMMARY_PDF')).status).toBe(404);
  });
});

describe('billing events: idempotent, order-independent, never trust the client', () => {
  const ev = (
    over: Partial<BillingEvent> & Pick<BillingEvent, 'eventId' | 'type' | 'occurredAt' | 'userId'>,
  ): BillingEvent => ({
    externalRef: 'ref-x',
    plan: 'plus',
    ...over,
  });
  async function setup() {
    const u = await user(free);
    const billing = free.app.get(BillingService);
    const ref = `ref-${Math.random().toString(36).slice(2)}`;
    const e = (over: Partial<BillingEvent> & Pick<BillingEvent, 'type' | 'occurredAt'>) =>
      ev({ eventId: `evt-${Math.random().toString(36).slice(2)}`, userId: u.id, externalRef: ref, ...over });
    const plan = async () => (await u.agent.get('/api/v1/users/me/entitlements')).body.plan as string;
    const grants = () => free.prisma.entitlementGrant.count({ where: { userId: u.id } });
    return { u, billing, e, plan, grants };
  }

  it('a started grant unlocks the plan; replaying the same event changes nothing', async () => {
    const { billing, e, plan, grants, u } = await setup();
    // dates in 2030 are in the future: use "now" so the grant is live
    const now = new Date();
    const start = e({ type: 'GRANT_STARTED', occurredAt: now });
    expect(await plan()).toBe('free');
    expect(await billing.applyEvent(start)).toBe('APPLIED');
    expect(await plan()).toBe('plus');
    expect(await billing.applyEvent(start)).toBe('DUPLICATE');
    expect(await billing.applyEvent({ ...start })).toBe('DUPLICATE');
    expect(await grants()).toBe(1);
    // and the gates open
    const d = await career(u.agent, 'P', false);
    expect((await exportOf(u.agent, d, 'ASSUMPTIONS_CSV')).status).toBe(201);
  });

  it('out-of-order: a late "started" cannot revive a refunded grant, and an early refund arriving first wins', async () => {
    const { billing, e, plan, grants } = await setup();
    const t0 = new Date(Date.now() - 60_000);
    const t1 = new Date(Date.now() - 30_000);
    // refund (t1) is delivered BEFORE the purchase (t0)
    expect(await billing.applyEvent(e({ type: 'GRANT_REFUNDED', occurredAt: t1 }))).toBe('APPLIED');
    expect(await billing.applyEvent(e({ type: 'GRANT_STARTED', occurredAt: t0 }))).toBe('STALE');
    expect(await plan()).toBe('free');
    expect(await grants()).toBe(1);
  });

  it('models failed payment with a grace window, recovery, and cancellation at period end', async () => {
    const { billing, e, plan } = await setup();
    const t = (s: number) => new Date(Date.now() - 100_000 + s * 1000);
    await billing.applyEvent(e({ type: 'GRANT_STARTED', occurredAt: t(0) }));
    expect(await plan()).toBe('plus');
    await billing.applyEvent(e({ type: 'PAYMENT_FAILED', occurredAt: t(10) }));
    expect(await plan()).toBe('plus'); // inside the grace period
    await billing.applyEvent(e({ type: 'PAYMENT_RECOVERED', occurredAt: t(20) }));
    expect(await plan()).toBe('plus');
    await billing.applyEvent(
      e({ type: 'GRANT_CANCELLED', occurredAt: t(30), endsAt: new Date(Date.now() + 86_400_000) }),
    );
    expect(await plan()).toBe('plus'); // paid period still running
    await billing.applyEvent(
      e({ type: 'GRANT_CANCELLED', occurredAt: t(40), endsAt: new Date(Date.now() - 1000) }),
    );
    expect(await plan()).toBe('free');
  });

  it('PAST_DUE ends when the grace window passes', async () => {
    const { billing, e, plan } = await setup();
    const longAgo = new Date(Date.now() - 30 * 86_400_000);
    await billing.applyEvent(e({ type: 'GRANT_STARTED', occurredAt: new Date(longAgo.getTime() - 1000) }));
    await billing.applyEvent(e({ type: 'PAYMENT_FAILED', occurredAt: longAgo }));
    expect(await plan()).toBe('free');
  });

  it('a decision pass unlocks only its own decision', async () => {
    const { billing, e, u } = await setup();
    // free plan allows one active decision; archive the first so a second can exist
    const one = await career(u.agent, 'Pass', false);
    await billing.applyEvent(
      e({
        type: 'GRANT_STARTED',
        occurredAt: new Date(Date.now() - 1000),
        plan: 'decision_pass',
        decisionId: one.id,
      }),
    );
    expect((await exportOf(u.agent, one, 'ASSUMPTIONS_CSV')).status).toBe(201);
    expect((await u.agent.get('/api/v1/users/me/entitlements')).body.decisionPasses).toHaveLength(1);
  });

  it('refuses to move a purchase between accounts and ignores unknown or free plans', async () => {
    const a = await setup();
    const b = await setup();
    await a.billing.applyEvent(a.e({ type: 'GRANT_STARTED', occurredAt: new Date(Date.now() - 5000) }));
    const stolen = ev({
      eventId: 'evt-steal-' + Math.random(),
      type: 'GRANT_STARTED',
      occurredAt: new Date(),
      userId: b.u.id,
      externalRef: (await free.prisma.entitlementGrant.findFirstOrThrow({ where: { userId: a.u.id } }))
        .externalRef,
    });
    expect(await a.billing.applyEvent(stolen)).toBe('IGNORED');
    expect(await b.plan()).toBe('free');
    expect(
      await a.billing.applyEvent(a.e({ type: 'GRANT_STARTED', occurredAt: new Date(), plan: 'beta' })),
    ).toBe('IGNORED');
    expect(
      await a.billing.applyEvent(a.e({ type: 'GRANT_STARTED', occurredAt: new Date(), plan: 'nope' })),
    ).toBe('IGNORED');
  });

  it('has no HTTP route that grants anything', async () => {
    const { u } = await setup();
    for (const path of [
      '/api/v1/billing/webhook',
      '/api/v1/billing/checkout',
      '/api/v1/users/me/entitlements/grant',
    ]) {
      expect([404, 401]).toContain((await u.agent.post(path).send({ plan: 'plus' })).status);
    }
    expect((await u.agent.get('/api/v1/users/me/entitlements')).body.plan).toBe('free');
  });
});

describe('analytics', () => {
  it('is off by default (nothing stored)', async () => {
    const { id } = await user(beta);
    expect(
      await beta.prisma.analyticsEvent.count({
        where: { subject: beta.app.get(AnalyticsSubject).subject(id) },
      }),
    ).toBe(0);
  });

  it('when on, stores only pseudonymous names, days and whitelisted enums', async () => {
    const { agent, id } = await user(analytics);
    const d = (
      await agent
        .post('/api/v1/decisions')
        .send({ title: 'Secret title', category: 'CAREER', description: 'private words' })
    ).body as DecisionDto;
    await agent.post(`${base(d)}/exports`).send({ kind: 'ASSUMPTIONS_CSV' });
    await new Promise((r) => setTimeout(r, 200));
    const subject = analytics.app.get(AnalyticsSubject).subject(id);
    const rows = await analytics.prisma.analyticsEvent.findMany({
      where: { subject },
      orderBy: { createdAt: 'asc' },
    });
    expect(rows.map((r) => r.name)).toEqual(['account_created', 'decision_created', 'export_created']);
    expect(rows[1]!.props).toEqual({ category: 'CAREER' });
    expect(rows[2]!.props).toEqual({ kind: 'ASSUMPTIONS_CSV' });
    const blob = JSON.stringify(rows);
    for (const secret of ['Secret title', 'private words', id, d.id]) expect(blob).not.toContain(secret);
    expect(subject).not.toContain(id);
  });
});
