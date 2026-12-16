import { z } from 'zod';

const name = z
  .string()
  .trim()
  .min(1, 'Give the scenario a name')
  .max(80, 'Keep the name under 80 characters');
const description = z.string().trim().max(500, 'Keep the description under 500 characters');
const version = z.number().int().min(1);

export const createScenarioSchema = z.object({ name, description: description.optional() }).strict();
export const updateScenarioSchema = z
  .object({ version, name: name.optional(), description: description.optional() })
  .strict()
  .refine((v) => v.name !== undefined || v.description !== undefined, 'Nothing to change');
export const duplicateScenarioSchema = z.object({ name: name.optional() }).strict();
export const scenarioVersionSchema = z.object({ version }).strict();
export const resetScenarioSchema = z
  .object({
    version,
    source: z.discriminatedUnion('type', [
      z.object({ type: z.literal('BASELINE') }).strict(),
      z.object({ type: z.literal('SCENARIO'), scenarioId: z.string().uuid() }).strict(),
    ]),
    dryRun: z.boolean().optional(),
  })
  .strict();

export type CreateScenarioInput = z.infer<typeof createScenarioSchema>;
export type UpdateScenarioInput = z.infer<typeof updateScenarioSchema>;
export type DuplicateScenarioInput = z.infer<typeof duplicateScenarioSchema>;
export type ScenarioVersionInput = z.infer<typeof scenarioVersionSchema>;
export type ResetScenarioInput = z.infer<typeof resetScenarioSchema>;
