import { describe, expect, it } from 'vitest';
import { aiEnabledFlagSchema, currencyCodeSchema } from './index';

describe('validation schemas', () => {
  it('accepts ISO currency codes and rejects others', () => {
    expect(currencyCodeSchema.safeParse('NPR').success).toBe(true);
    expect(currencyCodeSchema.safeParse('npr').success).toBe(false);
    expect(currencyCodeSchema.safeParse('USDX').success).toBe(false);
  });

  it('AI flag defaults to disabled', () => {
    expect(aiEnabledFlagSchema.parse(undefined)).toBe(false);
    expect(aiEnabledFlagSchema.parse('true')).toBe(true);
  });
});
