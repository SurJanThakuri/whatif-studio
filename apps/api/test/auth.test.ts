import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { lastToken, PASSWORD, startTestApp, uniqueEmail, type TestApp } from './support/app';

let t: TestApp;
beforeAll(async () => {
  t = await startTestApp();
});
afterAll(async () => t.close());

const cookieOf = (res: { headers: Record<string, unknown> }) =>
  String(res.headers['set-cookie']).split(';')[0] as string;

async function registered(email = uniqueEmail()) {
  const agent = t.agent();
  const res = await agent
    .post('/api/v1/auth/register')
    .send({ email, password: PASSWORD, displayName: 'Sam' });
  expect(res.status).toBe(201);
  return { agent, email, res };
}

describe('registration', () => {
  it('creates an account, signs in via an HttpOnly cookie, and never returns credentials', async () => {
    const { agent, email, res } = await registered();
    expect(res.body.user).toMatchObject({
      email,
      displayName: 'Sam',
      emailVerified: false,
      preferredCurrency: null,
    });
    expect(JSON.stringify(res.body)).not.toMatch(/password|hash|token/i);
    const cookie = String(res.headers['set-cookie']);
    expect(cookie).toMatch(/wi_session=/);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
    const me = await agent.get('/api/v1/users/me');
    expect(me.status).toBe(200);
    expect(me.body.user.email).toBe(email);
  });

  it('normalises email case and rejects duplicates with 409', async () => {
    const email = uniqueEmail();
    await registered(email);
    const dup = await t
      .agent()
      .post('/api/v1/auth/register')
      .send({ email: email.toUpperCase(), password: PASSWORD });
    expect(dup.status).toBe(409);
    expect(dup.body.error.code).toBe('EMAIL_IN_USE');
  });

  it('returns field-level validation errors in the standard format', async () => {
    const res = await t.agent().post('/api/v1/auth/register').send({ email: 'nope', password: 'short' });
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('VALIDATION_FAILED');
    expect(res.body.error.requestId).toBeTruthy();
    const paths = res.body.error.fields.map((f: { path: string }) => f.path);
    expect(paths).toEqual(expect.arrayContaining(['email', 'password']));
  });

  it('stores only an Argon2id hash, never the plaintext password', async () => {
    const { email } = await registered();
    const row = await t.prisma.user.findUniqueOrThrow({ where: { email } });
    expect(row.passwordHash).toMatch(/^\$argon2id\$v=19\$m=\d+,t=\d+,p=\d+\$/);
    expect(row.passwordHash).not.toContain(PASSWORD);
  });

  it('stores only a hash of the session token', async () => {
    const { res } = await registered();
    const token = /wi_session=([^;]+)/.exec(String(res.headers['set-cookie']))?.[1] as string;
    const stored = await t.prisma.session.findMany({ where: { tokenHash: token } });
    expect(stored).toHaveLength(0);
  });
});

describe('login and sessions', () => {
  it('rejects wrong password and unknown account with the same generic 401', async () => {
    const { email } = await registered();
    const wrong = await t.agent().post('/api/v1/auth/login').send({ email, password: 'wrong password here' });
    const unknown = await t
      .agent()
      .post('/api/v1/auth/login')
      .send({ email: uniqueEmail(), password: 'wrong password here' });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body.error.code).toBe('INVALID_CREDENTIALS');
    expect(wrong.body.error.message).toBe(unknown.body.error.message);
  });

  it('logs in and out; the old cookie stops working after logout', async () => {
    const { email } = await registered();
    const agent = t.agent();
    const login = await agent.post('/api/v1/auth/login').send({ email, password: PASSWORD });
    expect(login.status).toBe(200);
    expect((await agent.get('/api/v1/users/me')).status).toBe(200);
    const cookie = cookieOf(login);
    expect((await agent.post('/api/v1/auth/logout')).status).toBe(204);
    expect((await agent.get('/api/v1/users/me')).status).toBe(401);
    const replay = await request(t.app.getHttpServer()).get('/api/v1/users/me').set('Cookie', cookie);
    expect(replay.status).toBe(401);
  });

  it('denies unauthenticated and garbage-cookie requests', async () => {
    expect((await request(t.app.getHttpServer()).get('/api/v1/users/me')).status).toBe(401);
    const bad = await request(t.app.getHttpServer())
      .get('/api/v1/users/me')
      .set('Cookie', 'wi_session=garbage');
    expect(bad.status).toBe(401);
    expect(bad.body.error.code).toBe('UNAUTHENTICATED');
  });

  it('rejects expired sessions', async () => {
    const { agent, email } = await registered();
    const user = await t.prisma.user.findUniqueOrThrow({ where: { email } });
    await t.prisma.session.updateMany({
      where: { userId: user.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    expect((await agent.get('/api/v1/users/me')).status).toBe(401);
  });

  it('refresh rotates the token: the previous cookie is revoked', async () => {
    const { agent, res: reg } = await registered();
    const oldCookie = cookieOf(reg);
    const refreshed = await agent.post('/api/v1/auth/refresh');
    expect(refreshed.status).toBe(200);
    expect((await agent.get('/api/v1/users/me')).status).toBe(200);
    expect(
      (await request(t.app.getHttpServer()).get('/api/v1/users/me').set('Cookie', oldCookie)).status,
    ).toBe(401);
  });

  it('keeps two users isolated: each session only sees its own account', async () => {
    const a = await registered();
    const b = await registered();
    const meA = await a.agent.get('/api/v1/users/me');
    const meB = await b.agent.get('/api/v1/users/me');
    expect(meA.body.user.email).toBe(a.email);
    expect(meB.body.user.email).toBe(b.email);
    const patch = await a.agent.patch('/api/v1/users/me').send({ displayName: 'Only A' });
    expect(patch.status).toBe(200);
    expect((await b.agent.get('/api/v1/users/me')).body.user.displayName).toBe('Sam');
  });
});

describe('CSRF and headers', () => {
  it('rejects state-changing requests from a foreign origin', async () => {
    const { agent } = await registered();
    const res = await agent.post('/api/v1/auth/logout').set('Origin', 'https://evil.example');
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('CSRF_REJECTED');
    expect((await agent.get('/api/v1/users/me')).status).toBe(200);
  });

  it('rejects cross-site fetches that omit Origin', async () => {
    const res = await request(t.app.getHttpServer())
      .post('/api/v1/auth/login')
      .set('Sec-Fetch-Site', 'cross-site')
      .send({});
    expect(res.status).toBe(403);
  });

  it('sets security headers and disables caching on error bodies', async () => {
    const res = await request(t.app.getHttpServer()).get('/api/v1/users/me');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['content-security-policy']).toContain("default-src 'none'");
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['cache-control']).toBe('no-store');
  });
});

describe('password reset', () => {
  it('gives the same generic answer for known and unknown emails', async () => {
    const { email } = await registered();
    const known = await t.agent().post('/api/v1/auth/forgot-password').send({ email });
    const unknown = await t.agent().post('/api/v1/auth/forgot-password').send({ email: uniqueEmail() });
    expect(known.status).toBe(202);
    expect(unknown.status).toBe(202);
    expect(known.body).toEqual(unknown.body);
  });

  it('resets once, revokes every session, and the link cannot be reused', async () => {
    const { agent, email } = await registered();
    await t.agent().post('/api/v1/auth/forgot-password').send({ email });
    const token = lastToken(t.email, email);
    const newPassword = 'a brand new passphrase 42';
    const done = await t.agent().post('/api/v1/auth/reset-password').send({ token, password: newPassword });
    expect(done.status).toBe(200);
    expect((await agent.get('/api/v1/users/me')).status).toBe(401);
    expect((await t.agent().post('/api/v1/auth/login').send({ email, password: PASSWORD })).status).toBe(401);
    expect((await t.agent().post('/api/v1/auth/login').send({ email, password: newPassword })).status).toBe(
      200,
    );
    const reuse = await t
      .agent()
      .post('/api/v1/auth/reset-password')
      .send({ token, password: 'another passphrase 99' });
    expect(reuse.status).toBe(400);
    expect(reuse.body.error.code).toBe('INVALID_OR_EXPIRED_TOKEN');
  });

  it('rejects expired and invalid tokens', async () => {
    const { email } = await registered();
    await t.agent().post('/api/v1/auth/forgot-password').send({ email });
    const token = lastToken(t.email, email);
    const user = await t.prisma.user.findUniqueOrThrow({ where: { email } });
    await t.prisma.passwordResetToken.updateMany({
      where: { userId: user.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    const expired = await t
      .agent()
      .post('/api/v1/auth/reset-password')
      .send({ token, password: 'a brand new passphrase 42' });
    expect(expired.status).toBe(400);
    const invalid = await t
      .agent()
      .post('/api/v1/auth/reset-password')
      .send({ token: 'x'.repeat(43), password: 'a brand new passphrase 42' });
    expect(invalid.status).toBe(400);
  });

  it('two concurrent uses of one token succeed exactly once', async () => {
    const { email } = await registered();
    await t.agent().post('/api/v1/auth/forgot-password').send({ email });
    const token = lastToken(t.email, email);
    const results = await Promise.all(
      ['first concurrent pass 1', 'second concurrent pass 2'].map((password) =>
        t.agent().post('/api/v1/auth/reset-password').send({ token, password }),
      ),
    );
    expect(results.map((r) => r.status).sort()).toEqual([200, 400]);
  });
});

describe('email verification', () => {
  it('confirms the email with the emailed token, once', async () => {
    const { agent, email } = await registered();
    const token = lastToken(t.email, email);
    expect((await t.agent().post('/api/v1/auth/verify-email').send({ token })).status).toBe(200);
    expect((await agent.get('/api/v1/users/me')).body.user.emailVerified).toBe(true);
    expect((await t.agent().post('/api/v1/auth/verify-email').send({ token })).status).toBe(400);
  });

  it('can resend while signed in, and requires a session to do so', async () => {
    const { agent, email } = await registered();
    const before = t.email.outbox.filter((m) => m.to === email).length;
    expect((await agent.post('/api/v1/auth/resend-verification')).status).toBe(202);
    expect(t.email.outbox.filter((m) => m.to === email).length).toBe(before + 1);
    expect((await t.agent().post('/api/v1/auth/resend-verification')).status).toBe(401);
  });
});
