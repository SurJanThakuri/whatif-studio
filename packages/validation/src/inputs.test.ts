import { describe, expect, it } from 'vitest';
import { assumptionItemSchema, compareDecimal, parseAssumptionValue, putAssumptionsSchema } from './inputs';

const money = { dataType: 'MONEY', minValue: '0', maxValue: null } as const;

describe('compareDecimal', () => {
  it('compares without floating point error', () => {
    expect(compareDecimal('0.1', '0.10')).toBe(0);
    expect(compareDecimal('0.30', '0.3')).toBe(0);
    expect(compareDecimal('10', '9.99')).toBe(1);
    expect(compareDecimal('-1', '-2')).toBe(1);
    expect(compareDecimal('-0', '0')).toBe(0);
    expect(compareDecimal('123456789012345.99', '123456789012345.98')).toBe(1);
    expect(compareDecimal('abc', '1')).toBeNull();
  });
});

describe('parseAssumptionValue', () => {
  it('normalises money to a decimal string and enforces bounds', () => {
    expect(parseAssumptionValue(money, '1250.50')).toEqual({ ok: true, value: '1250.5' });
    expect(parseAssumptionValue(money, 0)).toEqual({ ok: true, value: '0' });
    expect(parseAssumptionValue(money, '-1').ok).toBe(false);
    expect(parseAssumptionValue(money, '1.234').ok).toBe(false);
    expect(parseAssumptionValue(money, '1e3').ok).toBe(false);
    expect(parseAssumptionValue(money, 'abc').ok).toBe(false);
    expect(parseAssumptionValue(money, '').ok).toBe(false);
  });
  it('allows negative percent within bounds', () => {
    const pct = { dataType: 'PERCENT', minValue: '-50', maxValue: '100' } as const;
    expect(parseAssumptionValue(pct, '-2.5')).toEqual({ ok: true, value: '-2.5' });
    expect(parseAssumptionValue(pct, '100.1').ok).toBe(false);
    expect(parseAssumptionValue(pct, '-50.1').ok).toBe(false);
  });
  it('validates integers, booleans, dates and text', () => {
    const int = { dataType: 'INTEGER', minValue: '1', maxValue: '600' } as const;
    expect(parseAssumptionValue(int, 12)).toEqual({ ok: true, value: 12 });
    expect(parseAssumptionValue(int, '12')).toEqual({ ok: true, value: 12 });
    expect(parseAssumptionValue(int, 1.5).ok).toBe(false);
    expect(parseAssumptionValue(int, 0).ok).toBe(false);
    expect(parseAssumptionValue(int, 601).ok).toBe(false);
    const none = { minValue: null, maxValue: null } as const;
    expect(parseAssumptionValue({ dataType: 'BOOLEAN', ...none }, true).ok).toBe(true);
    expect(parseAssumptionValue({ dataType: 'BOOLEAN', ...none }, 'yes').ok).toBe(false);
    expect(parseAssumptionValue({ dataType: 'DATE', ...none }, '2026-02-30').ok).toBe(false);
    expect(parseAssumptionValue({ dataType: 'DATE', ...none }, '2026-02-28').ok).toBe(true);
    expect(parseAssumptionValue({ dataType: 'TEXT', ...none }, '   ').ok).toBe(false);
  });
});

const base = { variableId: '8b8f1b0e-3f0a-4a0e-9f3a-111111111111', expectedVersion: null };

describe('assumption schemas', () => {
  it('unknown must not carry a value and known must', () => {
    expect(assumptionItemSchema.safeParse({ ...base, status: 'UNKNOWN' }).success).toBe(true);
    expect(assumptionItemSchema.safeParse({ ...base, status: 'UNKNOWN', value: '0' }).success).toBe(false);
    expect(assumptionItemSchema.safeParse({ ...base, status: 'ESTIMATE' }).success).toBe(false);
    expect(assumptionItemSchema.safeParse({ ...base, status: 'CONFIRMED', value: '0' }).success).toBe(true);
  });
  it('requires an explicit expectedVersion', () => {
    expect(assumptionItemSchema.safeParse({ variableId: base.variableId, status: 'UNKNOWN' }).success).toBe(
      false,
    );
  });
  it('rejects duplicate inputs in one request', () => {
    const item = { ...base, status: 'UNKNOWN' as const };
    expect(putAssumptionsSchema.safeParse({ assumptions: [item, item] }).success).toBe(false);
  });
});
