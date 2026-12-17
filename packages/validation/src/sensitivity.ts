import { z } from 'zod';

const decimal = z.string().regex(/^\d{1,12}(\.\d{1,4})?$/, 'Use a non-negative number');
const common = {
  scenarioId: z.string().uuid().nullable().optional(),
  optionId: z.string().uuid().nullable().optional(),
  metric: z.string().min(1).max(60),
};
export const sensitivitySchema = z.discriminatedUnion('mode', [
  z.object({ mode: z.literal('rank'), ...common, changePercent: z.number().min(1).max(50) }).strict(),
  z
    .object({
      mode: z.literal('sweep'),
      ...common,
      field: z.string().min(1).max(60),
      low: decimal,
      high: decimal,
      steps: z.number().int().min(3).max(21),
    })
    .strict(),
]);
export type SensitivityInput = z.infer<typeof sensitivitySchema>;
