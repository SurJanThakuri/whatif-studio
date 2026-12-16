import { randomUUID } from 'node:crypto';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';
import { createApp } from '../../src/app.factory';
import { validateEnv } from '../../src/config/env';
import { EmailService } from '../../src/infrastructure/email/email.service';
import { PrismaService } from '../../src/infrastructure/prisma/prisma.service';

export const ORIGIN = 'http://localhost:5173';
export const PASSWORD = 'correct horse battery staple';

/** Integration tests need a real PostgreSQL; fail loudly instead of silently skipping. */
export function testDatabaseUrl(): string {
  const url = process.env.TEST_DATABASE_URL;
  if (!url) {
    throw new Error('TEST_DATABASE_URL is required for API integration tests (see docs/TESTING_GUIDE.md).');
  }
  return url;
}

export interface TestApp {
  app: NestExpressApplication;
  prisma: PrismaService;
  email: EmailService;
  /** Agent that keeps cookies and sends the allowed Origin header. */
  agent: () => ReturnType<typeof request.agent>;
  close: () => Promise<void>;
}

export async function startTestApp(overrides: Record<string, string> = {}): Promise<TestApp> {
  const env = validateEnv({
    ...process.env,
    NODE_ENV: 'test',
    DATABASE_URL: testDatabaseUrl(),
    WEB_ORIGIN: ORIGIN,
    EMAIL_TRANSPORT: 'memory',
    LOG_LEVEL: 'error',
    AUTH_RATE_LIMIT_MAX: '1000',
    ...overrides,
  });
  const app = await createApp(env);
  await app.init();
  return {
    app,
    prisma: app.get(PrismaService),
    email: app.get(EmailService),
    agent: () => {
      const a = request.agent(app.getHttpServer());
      a.set('Origin', ORIGIN);
      return a;
    },
    close: () => app.close(),
  };
}

export const uniqueEmail = () => `user-${randomUUID()}@example.test`;

/** Extracts the token from the most recent emailed link. */
export function lastToken(email: EmailService, to: string): string {
  const mail = [...email.outbox].reverse().find((m) => m.to === to);
  const m = mail && /#token=([\w-]+)/.exec(mail.text);
  if (!m?.[1]) throw new Error(`No emailed token for ${to}`);
  return m[1];
}
