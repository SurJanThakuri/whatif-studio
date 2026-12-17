import { describe, expect, it } from 'vitest';
import { validateEnv } from './env';

describe('validateEnv', () => {
  it('applies defaults and keeps AI disabled', () => {
    const env = validateEnv({ DATABASE_URL: 'postgresql://x' });
    expect(env.AI_ENABLED).toBe(false);
    expect(env.API_PORT).toBe(3000);
  });

  it('fails fast when DATABASE_URL is missing', () => {
    expect(() => validateEnv({})).toThrow(/DATABASE_URL/);
  });

  it('does not echo configuration values in the error', () => {
    let message = '';
    try {
      validateEnv({ DATABASE_URL: 'secret-value', API_PORT: 'abc' });
    } catch (e) {
      message = (e as Error).message;
    }
    expect(message).toMatch(/API_PORT/);
    expect(message).not.toContain('secret-value');
  });

  describe('AI configuration', () => {
    const base = { DATABASE_URL: 'postgresql://x', AI_ENABLED: 'true' };
    it('treats blank AI_* lines as unset and needs no provider while disabled', () => {
      const env = validateEnv({
        DATABASE_URL: 'postgresql://x',
        AI_PROVIDER_BASE_URL: '',
        AI_PROVIDER_API_KEY: '',
      });
      expect(env.AI_PROVIDER_BASE_URL).toBeUndefined();
      expect(env.AI_DAILY_REQUEST_CAP).toBe(20);
    });
    it('requires a base URL and model when enabled', () => {
      expect(() => validateEnv(base)).toThrow(/AI_PROVIDER_BASE_URL/);
      expect(() => validateEnv({ ...base, AI_PROVIDER_BASE_URL: 'https://api.example.test/v1' })).toThrow(
        /AI_PROVIDER_MODEL/,
      );
    });
    it('allows https or loopback http only, with no embedded credentials', () => {
      const ok = { ...base, AI_PROVIDER_MODEL: 'm' };
      expect(validateEnv({ ...ok, AI_PROVIDER_BASE_URL: 'https://api.example.test/v1' }).AI_ENABLED).toBe(
        true,
      );
      expect(validateEnv({ ...ok, AI_PROVIDER_BASE_URL: 'http://localhost:11434/v1' }).AI_ENABLED).toBe(true);
      expect(() => validateEnv({ ...ok, AI_PROVIDER_BASE_URL: 'http://api.example.test/v1' })).toThrow(
        /https/,
      );
      expect(() => validateEnv({ ...ok, AI_PROVIDER_BASE_URL: 'https://u:p@api.example.test/v1' })).toThrow(
        /credentials/,
      );
    });
  });

  describe('billing, analytics and plans', () => {
    const base = { DATABASE_URL: 'postgresql://x' };
    it('defaults: beta plan, payments and analytics off', () => {
      const env = validateEnv(base);
      expect(env.DEFAULT_PLAN).toBe('beta');
      expect(env.BILLING_ENABLED).toBe(false);
      expect(env.ANALYTICS_ENABLED).toBe(false);
    });
    it('refuses to enable payments while no provider adapter exists', () => {
      expect(() => validateEnv({ ...base, BILLING_ENABLED: 'true' })).toThrow(/BILLING_ENABLED/);
    });
    it('requires a salt for analytics', () => {
      expect(() => validateEnv({ ...base, ANALYTICS_ENABLED: 'true' })).toThrow(/ANALYTICS_SALT/);
      expect(
        validateEnv({ ...base, ANALYTICS_ENABLED: 'true', ANALYTICS_SALT: 'x'.repeat(16) }).ANALYTICS_ENABLED,
      ).toBe(true);
    });
  });

  describe('email and sign-up configuration', () => {
    const base = { DATABASE_URL: 'postgresql://x' };
    const smtp = {
      ...base,
      EMAIL_TRANSPORT: 'smtp',
      SMTP_HOST: 'mail.example.test',
      EMAIL_FROM: 'a@example.test',
    };
    it('defaults to open sign-up', () => {
      expect(validateEnv(base).SIGNUP_MODE).toBe('open');
    });
    it('needs a host and a from address for smtp', () => {
      expect(() => validateEnv({ ...base, EMAIL_TRANSPORT: 'smtp' })).toThrow(/SMTP_HOST/);
      expect(validateEnv(smtp).SMTP_SECURITY).toBe('starttls');
    });
    it('needs SMTP user and password together', () => {
      expect(() => validateEnv({ ...smtp, SMTP_USER: 'u' })).toThrow(/SMTP_PASSWORD/);
    });
    it('refuses plaintext smtp in production', () => {
      expect(() => validateEnv({ ...smtp, NODE_ENV: 'production', SMTP_SECURITY: 'none' })).toThrow(
        /SMTP_SECURITY/,
      );
    });
    it('refuses verify mode without a working transport', () => {
      expect(() => validateEnv({ ...base, SIGNUP_MODE: 'verify', EMAIL_TRANSPORT: 'disabled' })).toThrow(
        /SIGNUP_MODE/,
      );
      expect(validateEnv({ ...smtp, SIGNUP_MODE: 'verify' }).SIGNUP_MODE).toBe('verify');
    });
  });
});
