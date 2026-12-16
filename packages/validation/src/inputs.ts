import { z } from 'zod';
const currencyCodeSchema = z.string().regex(/^[A-Z]{3}$/, 'Currency must be a 3-letter ISO 4217 code');

/**
 * Decimal-safe handling of money, percent and decimal inputs. Values are decimal STRINGS so no binary floating
 * point is ever involved in storage, comparison or validation.
 */
const DECIMAL_RE = /^-?(0|[1-9]\d{0,14})(\.\d+)?$/;

export interface ParsedDecimal {
  negative: boolean;
  int: string;
  frac: string;
}

export function parseDecimal(text: string): ParsedDecimal | null {
  if (!DECIMAL_RE.test(text)) return null;
  const negative = text.startsWith('-');
  const [int = '0', frac = ''] = (negative ? text.slice(1) : text).split('.');
  const isZero = /^0*$/.test(int + frac);
  return { negative: negative && !isZero, int, frac: frac.replace(/0+$/, '') };
}

/** -1, 0 or 1; null when either input is not a valid decimal. */
export function compareDecimal(a: string, b: string): -1 | 0 | 1 | null {
  const x = parseDecimal(a);
  const y = parseDecimal(b);
  if (!x || !y) return null;
  if (x.negative !== y.negative) return x.negative ? -1 : 1;
  const sign = x.negative ? -1 : 1;
  const w = Math.max(x.frac.length, y.frac.length);
  const nx = x.int + x.frac.padEnd(w, '0');
  const ny = y.int + y.frac.padEnd(w, '0');
  const len = Math.max(nx.length, ny.length);
  const px = nx.padStart(len, '0');
  const py = ny.padStart(len, '0');
  if (px === py) return 0;
  return ((px < py ? -1 : 1) * sign) as -1 | 1;
}

export const VARIABLE_DATA_TYPES = [
  'MONEY',
  'DECIMAL',
  'INTEGER',
  'PERCENT',
  'BOOLEAN',
  'DATE',
  'TEXT',
] as const;
export const ASSUMPTION_STATUSES = ['CONFIRMED', 'ESTIMATE', 'ASSUMPTION', 'UNKNOWN'] as const;
export const INPUT_LIMITS = {
  labelMax: 80,
  helpMax: 500,
  unitMax: 40,
  textValueMax: 500,
  sourceMax: 300,
  notesMax: 1000,
  maxVariables: 60,
  maxAssumptionsPerWrite: 100,
  moneyDecimals: 2,
  decimalDecimals: 4,
} as const;

export interface VariableRules {
  dataType: (typeof VARIABLE_DATA_TYPES)[number];
  minValue: string | null;
  maxValue: string | null;
}

export type ParsedValue = { ok: true; value: string | number | boolean } | { ok: false; message: string };

const fail = (message: string): ParsedValue => ({ ok: false, message });

/** Validates one raw value against a variable's declared type and bounds. The server calls this for every write. */
export function parseAssumptionValue(rules: VariableRules, raw: unknown): ParsedValue {
  switch (rules.dataType) {
    case 'MONEY':
    case 'DECIMAL':
    case 'PERCENT': {
      // Accept finite numbers too (JSON clients) but always normalise to a decimal string.
      const text = typeof raw === 'number' && Number.isFinite(raw) ? String(raw) : raw;
      if (typeof text !== 'string' || /e/i.test(text) || !parseDecimal(text.trim()))
        return fail('Enter a number, for example 1250.50.');
      const t = text.trim();
      const parsed = parseDecimal(t)!;
      const max = rules.dataType === 'MONEY' ? INPUT_LIMITS.moneyDecimals : INPUT_LIMITS.decimalDecimals;
      if (parsed.frac.length > max)
        return fail(max === 2 ? 'Use at most 2 decimal places.' : `Use at most ${max} decimal places.`);
      const norm = `${parsed.negative ? '-' : ''}${parsed.int}${parsed.frac ? `.${parsed.frac}` : ''}`;
      return bounded(rules, norm, norm);
    }
    case 'INTEGER': {
      const n = typeof raw === 'string' && /^-?\d{1,15}$/.test(raw.trim()) ? Number(raw.trim()) : raw;
      if (typeof n !== 'number' || !Number.isSafeInteger(n)) return fail('Enter a whole number.');
      return bounded(rules, String(n), n);
    }
    case 'BOOLEAN':
      return typeof raw === 'boolean' ? { ok: true, value: raw } : fail('Choose yes or no.');
    case 'DATE':
      return typeof raw === 'string' &&
        /^\d{4}-\d{2}-\d{2}$/.test(raw) &&
        !Number.isNaN(Date.parse(`${raw}T00:00:00Z`)) &&
        new Date(`${raw}T00:00:00Z`).toISOString().startsWith(raw)
        ? { ok: true, value: raw }
        : fail('Use a valid date.');
    case 'TEXT': {
      if (typeof raw !== 'string') return fail('Enter some text.');
      const t = raw.trim();
      if (!t) return fail('Enter some text.');
      return t.length > INPUT_LIMITS.textValueMax ? fail('That text is too long.') : { ok: true, value: t };
    }
  }
}

function bounded(rules: VariableRules, text: string, value: string | number): ParsedValue {
  if (rules.minValue !== null) {
    const c = compareDecimal(text, rules.minValue);
    if (c !== null && c < 0) return fail(`Must be at least ${rules.minValue}.`);
  }
  if (rules.maxValue !== null) {
    const c = compareDecimal(text, rules.maxValue);
    if (c !== null && c > 0) return fail(`Must be at most ${rules.maxValue}.`);
  }
  return { ok: true, value };
}

// ---------- schemas ----------

const label = z.string().trim().min(1, 'Enter a label').max(INPUT_LIMITS.labelMax, 'Label is too long');
const help = z.string().trim().max(INPUT_LIMITS.helpMax, 'Help text is too long');
const unit = z.string().trim().max(INPUT_LIMITS.unitMax, 'Unit is too long');
const bound = z
  .string()
  .trim()
  .refine((v) => parseDecimal(v) !== null, 'Use a plain number');
const version = z.number().int().min(1);

export const dataTypeSchema = z.enum(VARIABLE_DATA_TYPES);
export const assumptionStatusSchema = z.enum(ASSUMPTION_STATUSES);

export const createVariableSchema = z
  .object({
    label,
    description: help.optional(),
    group: z.string().trim().min(1).max(INPUT_LIMITS.labelMax).optional(),
    dataType: dataTypeSchema,
    unit: unit.nullable().optional(),
    currencyCode: currencyCodeSchema.nullable().optional(),
    required: z.boolean().optional(),
    perOption: z.boolean().optional(),
    minValue: bound.nullable().optional(),
    maxValue: bound.nullable().optional(),
  })
  .strict();

/** dataType is deliberately not editable: existing values would silently change meaning. */
export const updateVariableSchema = z
  .object({
    version,
    label: label.optional(),
    description: help.optional(),
    group: z.string().trim().min(1).max(INPUT_LIMITS.labelMax).optional(),
    unit: unit.nullable().optional(),
    currencyCode: currencyCodeSchema.nullable().optional(),
    required: z.boolean().optional(),
    minValue: bound.nullable().optional(),
    maxValue: bound.nullable().optional(),
  })
  .strict();

export const assumptionItemSchema = z
  .object({
    variableId: z.string().uuid(),
    optionId: z.string().uuid().nullable().optional(),
    status: assumptionStatusSchema,
    /** Required unless status is UNKNOWN; must be absent for UNKNOWN. */
    value: z
      .union([z.string().max(600), z.number(), z.boolean()])
      .nullable()
      .optional(),
    sourceDescription: z.string().trim().max(INPUT_LIMITS.sourceMax).nullable().optional(),
    notes: z.string().trim().max(INPUT_LIMITS.notesMax).nullable().optional(),
    /** Version of the existing row, or null when you expect none to exist yet. Protects confirmed inputs from silent overwrite. */
    expectedVersion: version.nullable(),
  })
  .strict()
  .superRefine((v, ctx) => {
    const hasValue = v.value !== undefined && v.value !== null && v.value !== '';
    if (v.status === 'UNKNOWN' && hasValue)
      ctx.addIssue({ code: 'custom', path: ['value'], message: 'An unknown input can’t have a value.' });
    if (v.status !== 'UNKNOWN' && !hasValue)
      ctx.addIssue({ code: 'custom', path: ['value'], message: 'Enter a value, or mark it unknown.' });
  });

export const putAssumptionsSchema = z
  .object({ assumptions: z.array(assumptionItemSchema).min(1).max(INPUT_LIMITS.maxAssumptionsPerWrite) })
  .strict()
  .superRefine((v, ctx) => {
    const seen = new Set<string>();
    v.assumptions.forEach((a, i) => {
      const k = `${a.variableId}:${a.optionId ?? ''}`;
      if (seen.has(k))
        ctx.addIssue({
          code: 'custom',
          path: ['assumptions', i],
          message: 'Duplicate input in this request.',
        });
      seen.add(k);
    });
  });

export type CreateVariableInput = z.infer<typeof createVariableSchema>;
export type UpdateVariableInput = z.infer<typeof updateVariableSchema>;
export type AssumptionItemInput = z.infer<typeof assumptionItemSchema>;
export type PutAssumptionsInput = z.infer<typeof putAssumptionsSchema>;
