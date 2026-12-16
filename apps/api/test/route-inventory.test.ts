import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startTestApp, type TestApp } from './support/app';

let t: TestApp;
beforeAll(async () => {
  t = await startTestApp();
});
afterAll(async () => t.close());

/** Guards against accidentally exposing a route: only these may be reachable without a session. */
const PUBLIC_ROUTES: Array<[string, string]> = [
  ['GET', '/api/v1/health'],
  ['GET', '/api/v1/health/live'],
  ['POST', '/api/v1/auth/register'],
  ['POST', '/api/v1/auth/login'],
  ['POST', '/api/v1/auth/forgot-password'],
  ['POST', '/api/v1/auth/reset-password'],
  ['POST', '/api/v1/auth/verify-email'],
];

describe('default-deny routing', () => {
  it('public health routes are reachable without a session', async () => {
    expect((await t.agent().get('/api/v1/health/live')).status).toBe(200);
    expect((await t.agent().get('/api/v1/health')).status).toBe(200);
  });

  it('every other registered route returns 401 without a session', async () => {
    const router = t.app.getHttpAdapter().getInstance() as {
      router?: { stack: Array<{ route?: { path: string; methods: Record<string, boolean> } }> };
      _router?: { stack: Array<{ route?: { path: string; methods: Record<string, boolean> } }> };
    };
    const stack = (router.router ?? router._router)?.stack ?? [];
    const routes = stack.flatMap((l) =>
      l.route
        ? Object.keys(l.route.methods).map((m) => [m.toUpperCase(), l.route!.path] as [string, string])
        : [],
    );
    expect(routes.length).toBeGreaterThan(8);
    const isPublic = (m: string, p: string) => PUBLIC_ROUTES.some(([pm, pp]) => pm === m && pp === p);
    for (const [method, path] of routes.filter(([m, p]) => !isPublic(m, p))) {
      const agent = t.agent();
      const res = await (agent as unknown as Record<string, (p: string) => Promise<{ status: number }>>)[
        method.toLowerCase()
      ]!(path);
      expect(res.status, `${method} ${path}`).toBe(401);
    }
  });
});
