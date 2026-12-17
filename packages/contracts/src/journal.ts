export type ActionStatus = 'TODO' | 'IN_PROGRESS' | 'DONE' | 'CANCELLED';

/** What the user was looking at when they decided: the projection later reviews are compared with. */
export interface OutcomeBasisDto {
  scenarioId: string | null;
  scenarioName: string | null;
  runId: string;
  calculatedAt: string;
}

export interface ExpectationDto {
  metricKey: string;
  label: string;
  /** Exact decimal string from the original snapshot. */
  value: string;
}

export interface OutcomeDto {
  id: string;
  selectedOptionId: string;
  selectedOptionName: string;
  rationale: string;
  /** Self-reported 1–5. Not a probability. */
  confidence: number | null;
  decidedAt: string;
  reviewAt: string | null;
  basis: OutcomeBasisDto | null;
  version: number;
  createdAt: string;
  /** Set when the decision was reopened; such an outcome is history. */
  supersededAt: string | null;
}

export interface OutcomeResponse {
  outcome: OutcomeDto | null;
  /** What the original projection said about the chosen option (empty when nothing was calculated). */
  expectation: ExpectationDto[];
  history: OutcomeDto[];
}

export interface ActionDto {
  id: string;
  title: string;
  description: string;
  dueAt: string | null;
  status: ActionStatus;
  version: number;
  createdAt: string;
  completedAt: string | null;
}
export interface ActionsResponse {
  actions: ActionDto[];
}

export interface ReviewValueDto {
  metricKey: string;
  label: string;
  /** From the original snapshot as it was when the review was written. */
  expected: string | null;
  actual: string;
  /** actual − expected, exact; null when there was no expectation. */
  difference: string | null;
}

export interface ReviewDto {
  id: string;
  outcomeId: string | null;
  reviewedAt: string;
  narrative: string;
  whatWentWell: string;
  whatChanged: string;
  lessonsLearned: string;
  actualValues: ReviewValueDto[];
  createdAt: string;
}
export interface ReviewsResponse {
  reviews: ReviewDto[];
}

export const JOURNAL_LIMITS = { maxActions: 100, maxActualValues: 10, textMax: 4000, titleMax: 120 } as const;
