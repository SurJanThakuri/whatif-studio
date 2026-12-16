import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PASSWORD, startTestApp, uniqueEmail, type TestApp } from './support/app';

let t: TestApp;
beforeAll(async () => {
  t = await startTestApp({ AUTH_RATE_LIMIT_MAX: '3', AUTH_RATE_LIMIT_WINDOW_SEC: '60' });
});
afterAll(async () => t.close());

describe('auth rate limiting', () => {
  it('returns 429 with Retry-After after too many login attempts', async () => {
    const email = uniqueEmail();
    const statuses: number[] = [];
    let last;
    for (let i = 0; i < 5; i++) {
      last = await t.agent().post('/api/v1/auth/login').send({ email, password: PASSWORD });
      statuses.push(last.status);
    }
    expect(statuses.slice(0, 3)).toEqual([401, 401, 401]);
    expect(statuses.slice(3)).toEqual([429, 429]);
    expect(Number(last?.headers['retry-after'])).toBeGreaterThan(0);
    expect(last?.body.error.code).toBe('RATE_LIMITED');
  });

  it('does not rate limit ordinary authenticated reads', async () => {
    const agent = t.agent();
    await agent.post('/api/v1/auth/register').send({ email: uniqueEmail(), password: PASSWORD });
    for (let i = 0; i < 8; i++) expect((await agent.get('/api/v1/users/me')).status).toBe(200);
  });
});
