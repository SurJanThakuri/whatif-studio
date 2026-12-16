import Decimal from 'decimal.js';
import { z } from 'zod';
import { InvalidInputError, type InputIssue } from './contract';

/**
 * Decimal arithmetic on an isolated Decimal constructor (no global configuration is touched).
 * Precision 40 significant digits; rounding ROUND_HALF_UP (ties round away from zero).
 * Money is rounded to 2 decimal places (cents) at every stored monthly amount; the scale is the same for all
 * currencies in v1 (see the model explanations).
 */
export const D = Decimal.clone({ precision: 40, rounding: Decimal.ROUND_HALF_UP });
export type Dec = InstanceType<typeof D>;

export const ZERO = new D(0);
export const roundMoney = (d: Dec): Dec => d.toDecimalPlaces(2, D.ROUND_HALF_UP);
/** Fixed-point string with exactly 2 decimals; never exponent notation. */
export const fmt = (d: Dec): string => roundMoney(d).toFixed(2);
export const sum = (xs: readonly Dec[]): Dec => xs.reduce((a, b) => a.plus(b), ZERO);

/** Annual effective rate given in percent → equivalent monthly rate: (1 + g)^(1/12) − 1. */
export const monthlyFromAnnualEffective = (percent: Dec): Dec =>
  percent.div(100).plus(1).pow(new D(1).div(12)).minus(1);

// ---------- shared zod pieces ----------

export const currencySchema = z.string().regex(/^[A-Z]{3}$/, 'Use a 3-letter ISO 4217 currency code');
const MONEY_RE = /^(0|[1-9]\d{0,14})(\.\d{1,2})?$/;
const PERCENT_RE = /^-?(0|[1-9]\d{0,2})(\.\d{1,4})?$/;

/** Non-negative decimal string with at most 2 decimals. Numbers are rejected so floats can never sneak in. */
export const moneySchema = z.string().regex(MONEY_RE, 'Use a non-negative amount with at most 2 decimals');
export const percentSchema = z
  .string()
  .regex(PERCENT_RE, 'Use a percentage with at most 4 decimals')
  .refine((v) => Number(v) >= -50 && Number(v) <= 100, 'Rate must be between -50 and 100 percent per year');
export const monthsSchema = (min: number, max = 600) => z.number().int().min(min).max(max);

/** Optional input: absent and null both mean "not provided" (never zero) and normalise to null. */
export const optional = <T extends z.ZodTypeAny>(s: T) =>
  s.nullish().transform((v): z.output<T> | null => (v === undefined ? null : (v as z.output<T> | null)));

export function parseWith<S extends z.ZodTypeAny>(schema: S, input: unknown): z.output<S> {
  const r = schema.safeParse(input);
  if (r.success) return r.data;
  const issues: InputIssue[] = r.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));
  throw new InvalidInputError(issues);
}
