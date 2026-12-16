import { describe, expect, it } from 'vitest';
import {
  changePasswordSchema,
  loginSchema,
  passwordSchema,
  registerSchema,
  updateProfileSchema,
} from './auth';

describe('auth schemas', () => {
  it('normalises email (trim + lowercase)', () => {
    expect(registerSchema.parse({ email: '  Sam@Example.TEST ', password: 'a long enough pass' }).email).toBe(
      'sam@example.test',
    );
  });

  it('enforces length-based password policy only', () => {
    expect(passwordSchema.safeParse('123456789').success).toBe(false);
    expect(passwordSchema.safeParse('aaaaaaaaaa').success).toBe(true);
    expect(passwordSchema.safeParse('x'.repeat(129)).success).toBe(false);
  });

  it('does not apply the new-password policy to login', () => {
    expect(loginSchema.safeParse({ email: 'a@b.co', password: 'short' }).success).toBe(true);
  });

  it('rejects an unchanged password', () => {
    const r = changePasswordSchema.safeParse({
      currentPassword: 'same password 1',
      newPassword: 'same password 1',
    });
    expect(r.success).toBe(false);
  });

  it('profile update is strict, validates locale/time zone/currency, and allows null currency', () => {
    expect(updateProfileSchema.safeParse({ preferredCurrency: null }).success).toBe(true);
    expect(
      updateProfileSchema.safeParse({ preferredCurrency: 'NPR', timezone: 'Asia/Kathmandu', locale: 'ne-NP' })
        .success,
    ).toBe(true);
    expect(updateProfileSchema.safeParse({ preferredCurrency: 'ZZZ' }).success).toBe(false);
    expect(updateProfileSchema.safeParse({ timezone: 'Not/AZone' }).success).toBe(false);
    expect(updateProfileSchema.safeParse({ email: 'x@y.co' }).success).toBe(false);
    expect(updateProfileSchema.safeParse({ completeOnboarding: false }).success).toBe(false);
  });
});
