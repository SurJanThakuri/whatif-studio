import { z } from 'zod';

/** Currency codes are ISO 4217 alphabetic codes, validated structurally. */
export const currencyCodeSchema = z.string().regex(/^[A-Z]{3}$/, 'Currency must be a 3-letter ISO 4217 code');

export const uuidSchema = z.string().uuid();

export const aiEnabledFlagSchema = z
  .enum(['true', 'false'])
  .default('false')
  .transform((v) => v === 'true');

export * from './auth';
export * from './decisions';
export * from './inputs';
export * from './scenarios';
export * from './sensitivity';
export * from './journal';
export * from './ai';
export * from './exports';
export * from './playground';
