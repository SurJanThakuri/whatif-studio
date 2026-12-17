import 'reflect-metadata';
// Imported here (in addition to app.factory) so Vercel's NestJS entrypoint detection recognizes this file.
import '@nestjs/core';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { createApp } from './app.factory';
import { validateEnv } from './config/env';

/** Loads the repo-root .env for local runs. Real environment variables always win; missing file is fine (production uses real env). */
function loadLocalEnv() {
  for (const candidate of [resolve(process.cwd(), '.env'), resolve(process.cwd(), '../../.env')]) {
    if (existsSync(candidate)) {
      const before = { ...process.env };
      process.loadEnvFile(candidate);
      Object.assign(process.env, before);
      return;
    }
  }
}

async function bootstrap() {
  loadLocalEnv();
  const env = validateEnv(process.env);
  const app = await createApp(env);
  await app.listen(env.API_PORT);
  process.stdout.write(
    JSON.stringify({
      time: new Date().toISOString(),
      level: 'info',
      message: `API listening on :${env.API_PORT}`,
      aiEnabled: env.AI_ENABLED,
    }) + '\n',
  );
}

void bootstrap();
