import { z } from 'zod';
import { aiEnabledFlagSchema } from '@whatif/validation';

const boolFlag = (def: 'true' | 'false') =>
  z
    .enum(['true', 'false'])
    .default(def)
    .transform((v) => v === 'true');

/** An empty `KEY=` line in .env means "not set". */
const blankToUndefined = <T extends z.ZodTypeAny>(schema: T) =>
  z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? undefined : v), schema);

const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    API_PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    WEB_ORIGIN: z.string().url().default('http://localhost:5173'),
    DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
    LOG_LEVEL: z.enum(['debug', 'info', 'warn', 'error']).default('info'),
    AI_ENABLED: aiEnabledFlagSchema,
    /** Plan everyone gets without a purchase. beta = everything unlimited; free = the limited free plan. */
    DEFAULT_PLAN: z.enum(['beta', 'free']).default('beta'),
    /** No billing provider is bundled; true is refused at startup until an adapter is installed. */
    BILLING_ENABLED: boolFlag('false'),
    /** Days a failed payment keeps its entitlement. */
    BILLING_GRACE_DAYS: z.coerce.number().int().min(0).max(30).default(7),
    /** Per user, per minute, across simulations and sensitivity runs. */
    /** Playground what-if calculations per user per minute (read-only, nothing stored). */
    PLAYGROUND_RATE_LIMIT_PER_MIN: z.coerce.number().int().min(1).default(600),
    COMPUTE_RATE_LIMIT_PER_MIN: z.coerce.number().int().min(1).max(10_000).default(60),
    EXPORT_TTL_HOURS: z.coerce.number().int().min(1).max(168).default(24),
    EXPORTS_PER_HOUR: z.coerce.number().int().min(1).max(1000).default(30),
    /** First-party product analytics, pseudonymous and aggregate-only. Needs ANALYTICS_SALT when on. */
    ANALYTICS_ENABLED: boolFlag('false'),
    ANALYTICS_SALT: blankToUndefined(z.string().min(16).optional()),
    /** OpenAI-compatible chat-completions base URL (https, or http on loopback for a local model). */
    AI_PROVIDER_BASE_URL: blankToUndefined(z.string().url().optional()),
    /** Optional: local models usually need none. Never logged. */
    AI_PROVIDER_API_KEY: blankToUndefined(z.string().min(1).optional()),
    AI_PROVIDER_MODEL: blankToUndefined(z.string().min(1).max(200).optional()),
    AI_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60_000).default(15_000),
    /** Per user, rolling 24 hours. Every provider call counts, including failures. */
    AI_DAILY_REQUEST_CAP: z.coerce.number().int().min(1).max(1000).default(20),
    /** Set true only behind a trusted reverse proxy so req.ip reflects the client. */
    TRUST_PROXY: boolFlag('false'),
    SESSION_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(30),
    /** console: log emails (dev only) · memory: keep in memory (tests) · disabled: send nothing. */
    EMAIL_TRANSPORT: z.enum(['console', 'memory', 'smtp', 'disabled']).default('console'),
    /** From header for outgoing mail, e.g. "WhatIf Studio <no-reply@example.com>". Required for smtp. */
    EMAIL_FROM: blankToUndefined(z.string().min(3).max(200).optional()),
    SMTP_HOST: blankToUndefined(z.string().min(1).max(253).optional()),
    SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
    /** starttls: upgrade on port 587 · tls: implicit TLS (port 465) · none: plaintext, loopback/dev only. */
    SMTP_SECURITY: z.enum(['starttls', 'tls', 'none']).default('starttls'),
    SMTP_USER: blankToUndefined(z.string().min(1).max(320).optional()),
    SMTP_PASSWORD: blankToUndefined(z.string().min(1).max(500).optional()),
    /** open: sign-up signs in immediately · verify: sign-up never reveals whether an email exists; email must be verified before sign-in. */
    SIGNUP_MODE: z.enum(['open', 'verify']).default('open'),
    AUTH_RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(10),
    AUTH_RATE_LIMIT_WINDOW_SEC: z.coerce.number().int().min(1).default(60),
    ACCOUNT_RETENTION_DAYS: z.coerce.number().int().min(0).default(30),
    /** Soft-deleted decisions are permanently removed after this many days. */
    DECISION_RETENTION_DAYS: z.coerce.number().int().min(0).default(30),
  })
  .superRefine((env, ctx) => {
    if (env.BILLING_ENABLED) {
      ctx.addIssue({
        code: 'custom',
        path: ['BILLING_ENABLED'],
        message: 'no billing provider adapter is installed; payments stay disabled until one is added',
      });
    }
    if (env.ANALYTICS_ENABLED && !env.ANALYTICS_SALT) {
      ctx.addIssue({
        code: 'custom',
        path: ['ANALYTICS_SALT'],
        message: 'required (16+ chars) when ANALYTICS_ENABLED=true',
      });
    }
    if (env.AI_ENABLED) {
      if (!env.AI_PROVIDER_BASE_URL) {
        ctx.addIssue({
          code: 'custom',
          path: ['AI_PROVIDER_BASE_URL'],
          message: 'required when AI_ENABLED=true',
        });
      } else {
        const u = new URL(env.AI_PROVIDER_BASE_URL);
        if (u.protocol !== 'https:' && !(u.protocol === 'http:' && LOOPBACK.has(u.hostname))) {
          ctx.addIssue({
            code: 'custom',
            path: ['AI_PROVIDER_BASE_URL'],
            message: 'must use https (plain http is allowed only for a local model on loopback)',
          });
        }
        if (u.username || u.password) {
          ctx.addIssue({
            code: 'custom',
            path: ['AI_PROVIDER_BASE_URL'],
            message: 'must not embed credentials; use AI_PROVIDER_API_KEY',
          });
        }
      }
      if (!env.AI_PROVIDER_MODEL) {
        ctx.addIssue({
          code: 'custom',
          path: ['AI_PROVIDER_MODEL'],
          message: 'required when AI_ENABLED=true',
        });
      }
    }
    if (env.EMAIL_TRANSPORT === 'smtp') {
      if (!env.SMTP_HOST) {
        ctx.addIssue({ code: 'custom', path: ['SMTP_HOST'], message: 'required when EMAIL_TRANSPORT=smtp' });
      }
      if (!env.EMAIL_FROM) {
        ctx.addIssue({ code: 'custom', path: ['EMAIL_FROM'], message: 'required when EMAIL_TRANSPORT=smtp' });
      }
      if (Boolean(env.SMTP_USER) !== Boolean(env.SMTP_PASSWORD)) {
        ctx.addIssue({
          code: 'custom',
          path: ['SMTP_PASSWORD'],
          message: 'SMTP_USER and SMTP_PASSWORD must be set together',
        });
      }
      if (env.NODE_ENV === 'production' && env.SMTP_SECURITY === 'none') {
        ctx.addIssue({
          code: 'custom',
          path: ['SMTP_SECURITY'],
          message: 'plaintext SMTP is not allowed in production; use starttls or tls',
        });
      }
    }
    if (env.SIGNUP_MODE === 'verify' && env.EMAIL_TRANSPORT === 'disabled') {
      ctx.addIssue({
        code: 'custom',
        path: ['SIGNUP_MODE'],
        message: 'verify mode needs a working email transport (smtp, or console/memory outside production)',
      });
    }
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
