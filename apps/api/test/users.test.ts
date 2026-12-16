import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PASSWORD, startTestApp, uniqueEmail, type TestApp } from './support/app';

let t: TestApp;
beforeAll(async () => {
  t = await startTestApp({ ACCOUNT_RETENTION_DAYS: '30' });
});
afterAll(async () => t.close());

async function signedIn() {
  const email = uniqueEmail();
  const agent = t.agent();
  await agent.post('/api/v1/auth/register').send({ email, password: PASSWORD });
  return { agent, email };
}

describe('profile settings', () => {
  it('updates locale, timezone, currency and AI consent (default off)', async () => {
    const { agent } = await signedIn();
    const before = await agent.get('/api/v1/users/me');
    expect(before.body.user).toMatchObject({
      locale: 'en',
      timezone: 'UTC',
      preferredCurrency: null,
      aiAssistanceEnabled: false,
      onboardingCompleted: false,
    });
    const res = await agent.patch('/api/v1/users/me').send({
      locale: 'en-GB',
      timezone: 'Asia/Kathmandu',
      preferredCurrency: 'NPR',
      completeOnboarding: true,
    });
    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({
      locale: 'en-GB',
      timezone: 'Asia/Kathmandu',
      preferredCurrency: 'NPR',
      onboardingCompleted: true,
    });
    const reread = await agent.get('/api/v1/users/me');
    expect(reread.body.user.preferredCurrency).toBe('NPR');
  });

  it('validates server-side and rejects unknown fields (no mass assignment)', async () => {
    const { agent } = await signedIn();
    const bad = await agent
      .patch('/api/v1/users/me')
      .send({ timezone: 'Mars/Base', preferredCurrency: 'XYZ1' });
    expect(bad.status).toBe(422);
    const paths = bad.body.error.fields.map((f: { path: string }) => f.path);
    expect(paths).toEqual(expect.arrayContaining(['timezone', 'preferredCurrency']));
    const mass = await agent
      .patch('/api/v1/users/me')
      .send({ email: 'x@example.test', emailVerifiedAt: new Date() });
    expect(mass.status).toBe(422);
  });

  it('requires authentication', async () => {
    const res = await request(t.app.getHttpServer())
      .patch('/api/v1/users/me')
      .set('Origin', 'http://localhost:5173')
      .send({ displayName: 'x' });
    expect(res.status).toBe(401);
  });
});

describe('change password', () => {
  it('requires the current password and signs out other sessions only', async () => {
    const { agent, email } = await signedIn();
    const other = t.agent();
    await other.post('/api/v1/auth/login').send({ email, password: PASSWORD });
    const wrong = await agent
      .post('/api/v1/users/me/password')
      .send({ currentPassword: 'not my password', newPassword: 'brand new passphrase 7' });
    expect(wrong.status).toBe(403);
    const ok = await agent
      .post('/api/v1/users/me/password')
      .send({ currentPassword: PASSWORD, newPassword: 'brand new passphrase 7' });
    expect(ok.status).toBe(204);
    expect((await agent.get('/api/v1/users/me')).status).toBe(200);
    expect((await other.get('/api/v1/users/me')).status).toBe(401);
    expect(
      (await t.agent().post('/api/v1/auth/login').send({ email, password: 'brand new passphrase 7' })).status,
    ).toBe(200);
  });

  it('refuses a new password equal to the current one', async () => {
    const { agent } = await signedIn();
    const res = await agent
      .post('/api/v1/users/me/password')
      .send({ currentPassword: PASSWORD, newPassword: PASSWORD });
    expect(res.status).toBe(422);
  });
});

describe('account deletion lifecycle', () => {
  it('needs the password, then blocks login and revokes sessions immediately', async () => {
    const { agent, email } = await signedIn();
    expect((await agent.delete('/api/v1/users/me').send({ password: 'nope nope nope' })).status).toBe(403);
    expect((await agent.get('/api/v1/users/me')).status).toBe(200);
    expect((await agent.delete('/api/v1/users/me').send({ password: PASSWORD })).status).toBe(204);
    expect((await agent.get('/api/v1/users/me')).status).toBe(401);
    expect((await t.agent().post('/api/v1/auth/login').send({ email, password: PASSWORD })).status).toBe(401);
    const row = await t.prisma.user.findUniqueOrThrow({ where: { email } });
    expect(row.deletedAt).not.toBeNull();
    const forgot = await t.agent().post('/api/v1/auth/forgot-password').send({ email });
    expect(forgot.status).toBe(202);
    expect(t.email.outbox.some((m) => m.to === email && m.subject.includes('Reset'))).toBe(false);
  });

  it('purges only accounts past the retention window, cascading their data', async () => {
    const { agent, email } = await signedIn();
    await agent.delete('/api/v1/users/me').send({ password: PASSWORD });
    const user = await t.prisma.user.findUniqueOrThrow({ where: { email } });
    const { UsersService } = await import('../src/modules/users/users.service');
    const users = t.app.get(UsersService);
    expect(await users.purgeDeletedAccounts(new Date())).toBeGreaterThanOrEqual(0);
    expect(await t.prisma.user.findUnique({ where: { id: user.id } })).not.toBeNull();
    const later = new Date(Date.now() + 31 * 86_400_000);
    expect(await users.purgeDeletedAccounts(later)).toBeGreaterThanOrEqual(1);
    expect(await t.prisma.user.findUnique({ where: { id: user.id } })).toBeNull();
    expect(await t.prisma.session.count({ where: { userId: user.id } })).toBe(0);
    const audit = await t.prisma.auditEvent.findMany({
      where: { resourceId: user.id, action: 'account.purged' },
    });
    expect(audit).toHaveLength(1);
    expect(JSON.stringify(audit)).not.toContain(email);
  });
});

describe('audit trail', () => {
  it('records lifecycle events without emails or secrets', async () => {
    const { agent, email } = await signedIn();
    await agent.patch('/api/v1/users/me').send({ displayName: 'Private Name' });
    const user = await t.prisma.user.findUniqueOrThrow({ where: { email } });
    const events = await t.prisma.auditEvent.findMany({ where: { actorUserId: user.id } });
    expect(events.map((e) => e.action)).toEqual(
      expect.arrayContaining(['account.registered', 'profile.updated']),
    );
    const dump = JSON.stringify(events);
    expect(dump).not.toContain(email);
    expect(dump).not.toContain('Private Name');
    expect(dump).not.toContain(PASSWORD);
  });
});
