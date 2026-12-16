import { z } from 'zod';

export const DECISION_LIMITS = {
  titleMax: 120,
  descriptionMax: 2000,
  nameMax: 80,
  maxActiveOptions: 10,
  maxFactors: 20,
  weightMin: 1,
  weightMax: 10,
} as const;

export const decisionCategorySchema = z.enum(['CAREER', 'EDUCATION', 'PURCHASE', 'CUSTOM']);
export const decisionStatusSchema = z.enum(['DRAFT', 'ACTIVE', 'DECIDED', 'ARCHIVED']);
export const factorTypeSchema = z.enum(['NUMERIC', 'QUALITATIVE', 'BOOLEAN', 'DATE', 'TEXT']);
export const factorDirectionSchema = z.enum(['HIGHER_IS_BETTER', 'LOWER_IS_BETTER']);

const title = z
  .string()
  .trim()
  .min(1, 'Give the decision a title')
  .max(DECISION_LIMITS.titleMax, 'Title is too long');
const description = z.string().trim().max(DECISION_LIMITS.descriptionMax, 'Description is too long');
const name = z.string().trim().min(1, 'Enter a name').max(DECISION_LIMITS.nameMax, 'Name is too long');
const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a valid date')
  .refine((v) => !Number.isNaN(Date.parse(`${v}T00:00:00Z`)), 'Use a valid date');
const version = z.number().int().min(1);

export const createDecisionSchema = z
  .object({
    title,
    description: description.optional(),
    category: decisionCategorySchema,
    targetDecisionDate: isoDate.nullable().optional(),
    /** Initial option names (optional starter list); the user can edit them freely. */
    options: z.array(name).max(DECISION_LIMITS.maxActiveOptions).optional(),
  })
  .strict();

export const updateDecisionSchema = z
  .object({
    version,
    title: title.optional(),
    description: description.optional(),
    targetDecisionDate: isoDate.nullable().optional(),
    reviewAt: isoDate.nullable().optional(),
  })
  .strict();

export const listDecisionsQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  cursor: z.string().max(200).optional(),
  view: z.enum(['active', 'archived', 'deleted']).default('active'),
});

export const createOptionSchema = z.object({ name, description: description.optional() }).strict();
export const updateOptionSchema = z
  .object({ version, name: name.optional(), description: description.optional() })
  .strict();

const weight = z.number().int().min(DECISION_LIMITS.weightMin).max(DECISION_LIMITS.weightMax);
export const createFactorSchema = z
  .object({
    name,
    description: description.optional(),
    factorType: factorTypeSchema.optional(),
    weight: weight.nullable().optional(),
    direction: factorDirectionSchema.nullable().optional(),
  })
  .strict();
export const updateFactorSchema = createFactorSchema.partial().extend({ version }).strict();

export const reorderSchema = z
  .object({ ids: z.array(z.string().uuid()).min(1).max(50) })
  .strict()
  .refine((v) => new Set(v.ids).size === v.ids.length, 'Duplicate ids');

export type CreateDecisionInput = z.infer<typeof createDecisionSchema>;
export type UpdateDecisionInput = z.infer<typeof updateDecisionSchema>;
export type ListDecisionsQuery = z.infer<typeof listDecisionsQuerySchema>;
export type CreateOptionInput = z.infer<typeof createOptionSchema>;
export type UpdateOptionInput = z.infer<typeof updateOptionSchema>;
export type CreateFactorInput = z.infer<typeof createFactorSchema>;
export type UpdateFactorInput = z.infer<typeof updateFactorSchema>;
export type ReorderInput = z.infer<typeof reorderSchema>;
export type DecisionCategory = z.infer<typeof decisionCategorySchema>;
export type DecisionStatus = z.infer<typeof decisionStatusSchema>;
export type FactorType = z.infer<typeof factorTypeSchema>;
export type FactorDirection = z.infer<typeof factorDirectionSchema>;
