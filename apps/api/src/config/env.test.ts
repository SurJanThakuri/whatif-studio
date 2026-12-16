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
});
