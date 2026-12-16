import { z } from 'zod';
import { aiEnabledFlagSchema } from '@whatif/validation';

const boolFlag = (def: 'true' | 'false') =>
  z
    .enum(['true', 'false'])
    .default(def)
    .transform((v) => v === 'true');

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    API_PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    WEB_ORIGIN: z.string().url().default('http://localhost:5173'),
    DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
    LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
    AI_ENABLED: aiEnabledFlagSchema,
    /** Set true only behind a trusted reverse proxy so req.ip reflects the client. */
    TRUST_PROXY: boolFlag('false'),
    SESSION_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(30),
    /** console: log emails (dev only) · memory: keep in memory (tests) · disabled: send nothing. */
    EMAIL_TRANSPORT: z.enum(['console', 'memory', 'disabled']).default('console'),
    AUTH_RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(10),
    AUTH_RATE_LIMIT_WINDOW_SEC: z.coerce.number().int().min(1).default(60),
    ACCOUNT_RETENTION_DAYS: z.coerce.number().int().min(0).default(30),
    /** Soft-deleted decisions are permanently removed after this many days. */
    DECISION_RETENTION_DAYS: z.coerce.number().int().min(0).default(30),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV === 'production' && env.EMAIL_TRANSPORT === 'console') {
      ctx.addIssue({
        code: 'custom',
        path: ['EMAIL_TRANSPORT'],
        message: 'console transport would log tokens; use a real provider or "disabled" in production',
      });
    }
  });

export type AppEnv = z.infer<typeof envSchema>;
export const APP_ENV = Symbol('APP_ENV');

/** Fails fast at startup with a readable message; never prints values. */
export function validateEnv(raw: Record<string, unknown>): AppEnv {
  const parsed = envSchema.safeParse(raw);
  if (!parsed.success) {
    const problems = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Invalid environment configuration — ${problems}`);
  }
  return parsed.data;
}
