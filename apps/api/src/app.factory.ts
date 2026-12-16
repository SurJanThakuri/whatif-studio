import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { AllExceptionsFilter } from './common/http-exception.filter';
import { JsonLogger } from './common/logger';
import { requestContext } from './common/request-id.middleware';
import type { AppEnv } from './config/env';

/** Shared by main.ts and integration tests so both exercise the same wiring. */
export async function createApp(env: AppEnv): Promise<NestExpressApplication> {
  const logger = new JsonLogger(env.LOG_LEVEL);
  const app = await NestFactory.create<NestExpressApplication>(AppModule.forRoot(env), {
    logger,
    bufferLogs: false,
  });
  app.disable('x-powered-by');
  if (env.TRUST_PROXY) app.set('trust proxy', 1);
  app.use(
    helmet({ contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } } }),
  );
  app.setGlobalPrefix('api/v1');
  app.use(requestContext(logger));
  app.useGlobalFilters(new AllExceptionsFilter(logger));
  app.enableCors({ origin: [env.WEB_ORIGIN], credentials: true });
  app.enableShutdownHooks();
  return app;
}
