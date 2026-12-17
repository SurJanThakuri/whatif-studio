import { z } from 'zod';
import {
  DECISION_LIMITS,
  decisionCategorySchema,
  factorDirectionSchema,
  factorTypeSchema,
} from './decisions';

export const AI_LIMITS = {
  textMin: 10,
  textMax: 2000,
  maxOptions: 10,
  maxFactors: 8,
  maxQuestions: 6,
  questionMax: 200,
  summaryMax: 600,
  claimMax: 300,
  maxClaims: 8,
  maxEvidence: 5,
} as const;

// ---------- requests (user → server) ----------

export const structureDecisionRequestSchema = z
  .object({
    text: z
      .string()
      .trim()
      .min(AI_LIMITS.textMin, 'Describe your decision in a sentence or two')
      .max(AI_LIMITS.textMax),
  })
  .strict();

export const decisionAiRequestSchema = z.object({ decisionId: z.string().uuid() }).strict();

export const explainSnapshotRequestSchema = z
  .object({ decisionId: z.string().uuid(), snapshotId: z.string().uuid() })
  .strict();

// ---------- provider output (model → server). Strict: unknown keys are rejected, never trusted. ----------

const text = (max: number) => z.string().trim().min(1).max(max);

export const structuredDecisionOutputSchema = z
  .object({
    title: text(DECISION_LIMITS.titleMax),
    category: decisionCategorySchema,
    options: z.array(text(DECISION_LIMITS.nameMax)).min(2).max(AI_LIMITS.maxOptions),
  })
  .strict();

export const factorSuggestionSchema = z
  .object({
    name: text(DECISION_LIMITS.nameMax),
    description: z.string().trim().max(300).default(''),
    factorType: factorTypeSchema,
    direction: factorDirectionSchema.nullable(),
    rationale: text(300),
  })
  .strict();

export const variableSuggestionsOutputSchema = z
  .object({
    factors: z.array(factorSuggestionSchema).max(AI_LIMITS.maxFactors),
    missingQuestions: z.array(text(AI_LIMITS.questionMax)).max(AI_LIMITS.maxQuestions),
  })
  .strict();

export const reviewQuestionsOutputSchema = z
  .object({ questions: z.array(text(AI_LIMITS.questionMax)).min(1).max(AI_LIMITS.maxQuestions) })
  .strict();

export const explanationOutputSchema = z
  .object({
    summary: text(AI_LIMITS.summaryMax),
    claims: z
      .array(
        z
          .object({
            text: text(AI_LIMITS.claimMax),
            evidence: z.array(text(200)).min(1).max(AI_LIMITS.maxEvidence),
          })
          .strict(),
      )
      .min(1)
      .max(AI_LIMITS.maxClaims),
  })
  .strict();

export type StructureDecisionRequest = z.infer<typeof structureDecisionRequestSchema>;
export type DecisionAiRequest = z.infer<typeof decisionAiRequestSchema>;
export type ExplainSnapshotRequest = z.infer<typeof explainSnapshotRequestSchema>;
export type StructuredDecisionOutput = z.infer<typeof structuredDecisionOutputSchema>;
export type VariableSuggestionsOutput = z.infer<typeof variableSuggestionsOutputSchema>;
export type ReviewQuestionsOutput = z.infer<typeof reviewQuestionsOutputSchema>;
export type ExplanationOutput = z.infer<typeof explanationOutputSchema>;
