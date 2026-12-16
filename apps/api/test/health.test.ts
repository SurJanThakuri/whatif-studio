import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.factory';
import { validateEnv } from '../src/config/env';

// Integration test: boots the real app. With a reachable DATABASE_URL it checks "up";
// the "database down" case uses an unreachable port and needs no running database.
async function boot(databaseUrl: string) {
  process.env.DATABASE_URL = databaseUrl;
  const app = await createApp(validateEnv({ ...process.env, LOG_LEVEL: 'error' }));
  await app.init();
  return app;
}

describe('GET /api/v1/health (database unreachable)', () => {
  let app: NestExpressApplication;
  beforeAll(async () => {
    app = await boot('postgresql://u:p@127.0.0.1:1/none?connect_timeout=1');
  });
  afterAll(async () => app.close());

  it('stays live but reports the database as down with 503', async () => {
    const live = await request(app.getHttpServer()).get('/api/v1/health/live');
    expect(live.status).toBe(200);

    const res = await request(app.getHttpServer()).get('/api/v1/health');
    expect(res.status).toBe(503);
    expect(res.body.app.status).toBe('up');
    expect(res.body.database.status).toBe('down');
    expect(res.body.status).toBe('degraded');
  });

  it('sets a request id and uses the consistent error format for unknown routes', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/nope').set('x-request-id', 'not-a-uuid');
    expect(res.status).toBe(404);
    expect(res.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
    expect(res.body.error).toMatchObject({ code: 'NOT_FOUND', requestId: res.headers['x-request-id'] });
  });
});

const realDb = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
describe.skipIf(!process.env.TEST_DATABASE_URL)('GET /api/v1/health (real database)', () => {
  let app: NestExpressApplication;
  beforeAll(async () => {
    app = await boot(realDb as string);
  });
  afterAll(async () => app.close());

  it('reports app and database up', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ status: 'ok', app: { status: 'up' }, database: { status: 'up' } });
  });
});
