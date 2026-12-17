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
});
