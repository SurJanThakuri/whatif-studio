import { z } from 'zod';

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a date like 2027-01-31');
const text = (max: number) => z.string().trim().max(max, `Keep this under ${max} characters`);
const LONG = 4000;

export const putOutcomeSchema = z
  .object({
    selectedOptionId: z.string().uuid(),
    rationale: text(LONG).default(''),
    confidence: z.number().int().min(1).max(5).nullable().optional(),
    decidedAt: day,
    reviewAt: day.nullable().optional(),
    /** null = the baseline's latest calculation; omit/undefined = same. */
    basisScenarioId: z.string().uuid().nullable().optional(),
    /** null when recording the first outcome; the current version when changing it. */
    expectedVersion: z.number().int().min(1).nullable(),
  })
  .strict();
export type PutOutcomeInput = z.infer<typeof putOutcomeSchema>;

export const createActionSchema = z
  .object({
    title: text(120).min(1, 'Give the action a title'),
    description: text(1000).default(''),
    dueAt: day.nullable().optional(),
  })
  .strict();
export type CreateActionInput = z.infer<typeof createActionSchema>;

export const updateActionSchema = z
  .object({
    version: z.number().int().min(1),
    title: text(120).min(1).optional(),
    description: text(1000).optional(),
    dueAt: day.nullable().optional(),
    status: z.enum(['TODO', 'IN_PROGRESS', 'DONE', 'CANCELLED']).optional(),
  })
  .strict()
  .refine((v) => Object.keys(v).some((k) => k !== 'version'), 'Nothing to change');
export type UpdateActionInput = z.infer<typeof updateActionSchema>;

export const createReviewSchema = z
  .object({
    reviewedAt: day.optional(),
    narrative: text(LONG).default(''),
    whatWentWell: text(LONG).default(''),
    whatChanged: text(LONG).default(''),
    lessonsLearned: text(LONG).default(''),
    actualValues: z
      .array(
        z
          .object({
            metricKey: z.string().min(1).max(60),
            actual: z.string().regex(/^-?\d{1,12}(\.\d{1,2})?$/, 'Use a number such as 1250.50'),
          })
          .strict(),
      )
      .max(10)
      .default([]),
  })
  .strict()
  .refine(
    (v) => v.narrative || v.whatWentWell || v.whatChanged || v.lessonsLearned || v.actualValues.length > 0,
    'Write something or enter an actual value',
  );
export type CreateReviewInput = z.infer<typeof createReviewSchema>;
