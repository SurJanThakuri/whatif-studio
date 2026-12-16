import 'reflect-metadata';
import { createApp } from './app.factory';
import { validateEnv } from './config/env';

async function bootstrap() {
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
