import { z } from 'zod';

/** What-if values for the playground. Nothing here is stored: they are applied to a throwaway calculation. */
export const PLAYGROUND_LIMITS = { maxChanges: 60 } as const;

export const playgroundSchema = z
  .object({
    /** Scenario whose values are the starting point; null/omitted = the baseline. */
    scenarioId: z.string().uuid().nullable().optional(),
    changes: z
      .array(
        z
          .object({
            field: z.string().min(1).max(60),
            /** Null applies to every option that has the field; an id applies to that option only. */
            optionId: z.string().uuid().nullable().optional(),
            value: z.string().regex(/^-?\d{1,12}(\.\d{1,4})?$/, 'Use a number such as 1250.50'),
          })
          .strict(),
      )
      .max(PLAYGROUND_LIMITS.maxChanges)
      .default([]),
  })
  .strict();
export type PlaygroundInput = z.infer<typeof playgroundSchema>;
