import { createServer, type Server } from 'node:net';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { EmailService } from '../src/infrastructure/email/email.service';
import { lastToken, PASSWORD, startTestApp, uniqueEmail, type TestApp } from './support/app';

let t: TestApp;
beforeAll(async () => {
  t = await startTestApp({ SIGNUP_MODE: 'verify' });
});
afterAll(async () => t.close());

const register = (email: string, password = PASSWORD) =>
  t.agent().post('/api/v1/auth/register').send({ email, password });
const mailsTo = (to: string) => t.email.outbox.filter((m) => m.to === to);

describe('sign-up in verify mode (D-09)', () => {
  it('answers 202 with no session and no user data, and emails a verification link', async () => {
    const email = uniqueEmail();
    const res = await register(email);
    expect(res.status).toBe(202);
    expect(res.body).toEqual({
      status: 'verification_required',
      message: expect.any(String),
    });
    expect(res.headers['set-cookie']).toBeUndefined();
    expect(mailsTo(email)).toHaveLength(1);
    expect(mailsTo(email)[0]?.subject).toMatch(/confirm/i);
  });

  it('gives an identical response for an address that already has a verified account', async () => {
    const email = uniqueEmail();
    await register(email);
    await t
      .agent()
      .post('/api/v1/auth/verify-email')
      .send({ token: lastToken(t.email, email) });
    const fresh = await register(uniqueEmail());
    const dup = await register(email, 'another long passphrase here');
    expect(dup.status).toBe(fresh.status);
    expect(dup.body).toEqual(fresh.body);
    expect(dup.headers['set-cookie']).toBeUndefined();
    // The real owner is told by mail, and the account is untouched.
    const notice = mailsTo(email).at(-1);
    expect(notice?.subject).toMatch(/already|tried/i);
    expect(notice?.text).not.toMatch(/#token=/);
    const login = await t.agent().post('/api/v1/auth/login').send({ email, password: PASSWORD });
    expect(login.status).toBe(200);
  });

  it('blocks sign-in until the email is verified, then allows it', async () => {
    const email = uniqueEmail();
    await register(email);
    const blocked = await t.agent().post('/api/v1/auth/login').send({ email, password: PASSWORD });
    expect(blocked.status).toBe(403);
    expect(blocked.body.error.code).toBe('EMAIL_NOT_VERIFIED');
    expect(blocked.headers['set-cookie']).toBeUndefined();
    const wrong = await t.agent().post('/api/v1/auth/login').send({ email, password: 'wrong password here' });
    expect(wrong.status).toBe(401); // only the real owner of the password learns the account is unverified
    const ok = await t
      .agent()
      .post('/api/v1/auth/verify-email')
      .send({ token: lastToken(t.email, email) });
    expect(ok.status).toBeLessThan(300);
    const login = await t.agent().post('/api/v1/auth/login').send({ email, password: PASSWORD });
    expect(login.status).toBe(200);
    expect(login.body.user.emailVerified).toBe(true);
  });

  it('lets the newest sign-up win on an unverified address so a pre-registration cannot hold it', async () => {
    const email = uniqueEmail();
    await register(email, 'attacker chosen passphrase');
    await register(email, PASSWORD);
    const token = lastToken(t.email, email);
    await t.agent().post('/api/v1/auth/verify-email').send({ token });
    const attacker = await t
      .agent()
      .post('/api/v1/auth/login')
      .send({ email, password: 'attacker chosen passphrase' });
    expect(attacker.status).toBe(401);
    const owner = await t.agent().post('/api/v1/auth/login').send({ email, password: PASSWORD });
    expect(owner.status).toBe(200);
  });

  it('treats a completed password reset as proof of the address', async () => {
    const email = uniqueEmail();
    await register(email);
    await t.agent().post('/api/v1/auth/forgot-password').send({ email });
    const reset = await t
      .agent()
      .post('/api/v1/auth/reset-password')
      .send({ token: lastToken(t.email, email), password: 'a brand new passphrase' });
    expect(reset.status).toBeLessThan(300);
    const login = await t
      .agent()
      .post('/api/v1/auth/login')
      .send({ email, password: 'a brand new passphrase' });
    expect(login.status).toBe(200);
  });

  it('keeps validation errors for malformed input', async () => {
    const res = await register('nope', 'short');
    expect(res.status).toBe(422);
  });
});

describe('SMTP transport', () => {
  let server: Server;
  let received = '';
  let port = 0;
  beforeAll(async () => {
    server = createServer((sock) => {
      let inData = false;
      let buf = '';
      sock.write('220 fake ESMTP\r\n');
      sock.on('data', (chunk) => {
        buf += chunk.toString('utf8');
        if (inData) {
          if (buf.includes('\r\n.\r\n')) {
            received += buf;
            buf = '';
            inData = false;
            sock.write('250 queued\r\n');
          }
          return;
        }
        let i: number;
        while (!inData && (i = buf.indexOf('\r\n')) >= 0) {
          const line = buf.slice(0, i);
          buf = buf.slice(i + 2);
          const cmd = line.slice(0, 4).toUpperCase();
          if (cmd === 'EHLO') sock.write('250 fake\r\n');
          else if (cmd === 'DATA') {
            sock.write('354 go\r\n');
            inData = true;
          } else if (cmd === 'QUIT') sock.end('221 bye\r\n');
          else sock.write('250 ok\r\n');
        }
      });
    });
    await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
    port = (server.address() as AddressInfo).port;
  });
  afterAll(async () => new Promise<void>((r) => server.close(() => r())));

  it('delivers a message through a real SMTP conversation', async () => {
    const app = await startTestApp({
      EMAIL_TRANSPORT: 'smtp',
      SMTP_HOST: '127.0.0.1',
      SMTP_PORT: String(port),
      SMTP_SECURITY: 'none',
      EMAIL_FROM: 'WhatIf Studio <no-reply@example.test>',
      SIGNUP_MODE: 'verify',
    });
    try {
      const email = uniqueEmail();
      const res = await app.agent().post('/api/v1/auth/register').send({ email, password: PASSWORD });
      expect(res.status).toBe(202);
      expect(received).toContain(`To: ${email}`);
      expect(received).toContain('From: WhatIf Studio <no-reply@example.test>');
      expect(received).toMatch(/verify-email#token=/);
    } finally {
      await app.close();
    }
  });

  it('does not fail sign-up when the SMTP server is unreachable', async () => {
    const app = await startTestApp({
      EMAIL_TRANSPORT: 'smtp',
      SMTP_HOST: '127.0.0.1',
      SMTP_PORT: '1',
      SMTP_SECURITY: 'none',
      EMAIL_FROM: 'no-reply@example.test',
      SIGNUP_MODE: 'verify',
    });
    try {
      expect(app.app.get(EmailService)).toBeTruthy();
      const res = await app
        .agent()
        .post('/api/v1/auth/register')
        .send({ email: uniqueEmail(), password: PASSWORD });
      expect(res.status).toBe(202);
    } finally {
      await app.close();
    }
  });
});
