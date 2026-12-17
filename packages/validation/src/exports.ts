import { z } from 'zod';

export const exportKindSchema = z.enum(['ASSUMPTIONS_CSV', 'SNAPSHOTS_CSV', 'COMPARISON_CSV', 'SUMMARY_PDF']);
export const createExportSchema = z.object({ kind: exportKindSchema }).strict();
export type CreateExportInput = z.infer<typeof createExportSchema>;
