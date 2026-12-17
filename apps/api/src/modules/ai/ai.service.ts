import { Inject, Injectable } from '@nestjs/common';
import type {
  AiStatusDto,
  ExplanationDraft,
  ReviewQuestionsDraft,
  StructuredDecisionDraft,
  VariableSuggestionsDraft,
} from '@whatif/contracts';
import {
  explanationOutputSchema,
  reviewQuestionsOutputSchema,
  structuredDecisionOutputSchema,
  variableSuggestionsOutputSchema,
  type StructureDecisionRequest,
} from '@whatif/validation';
import type { z } from 'zod';
import { DomainException } from '../../common/http-exception.filter';
import { APP_ENV, type AppEnv } from '../../config/env';
import { AuditService } from '../../infrastructure/audit/audit.service';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { DecisionsService } from '../decisions/decisions.service';
import { SimulationsService } from '../simulations/simulations.service';
import { flattenFacts, groundExplanation } from './ai.grounding';
import { dataBlock, SYSTEM } from './ai.prompts';
import { AI_PROVIDER, AiProviderError, type AiProvider } from './ai.provider';

const DAY_MS = 86_400_000;
type Feature = 'structure-decision' | 'suggest-variables' | 'suggest-review-questions' | 'explain-snapshot';

/** Models often wrap JSON in a code fence; anything else that is not JSON is rejected. */
function parseJson(raw: string): unknown {
  const t = raw
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '');
  try {
    return JSON.parse(t) as unknown;
  } catch {
    return undefined;
  }
}

const badOutput = () =>
  new DomainException(502, 'AI_BAD_OUTPUT', 'The AI suggestion could not be used. Nothing was changed.');

/**
 * Optional AI drafting. Contract: nothing here writes decision data, every answer is a draft the user must
 * accept through the normal endpoints, and the app works the same when this is unavailable.
 */
@Injectable()
export class AiService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly decisions: DecisionsService,
    private readonly simulations: SimulationsService,
    @Inject(AI_PROVIDER) private readonly provider: AiProvider,
    @Inject(APP_ENV) private readonly env: AppEnv,
  ) {}

  private async used(userId: string): Promise<number> {
    return this.prisma.aiUsageEvent.count({
      where: { userId, createdAt: { gt: new Date(Date.now() - DAY_MS) } },
    });
  }

  async status(userId: string): Promise<AiStatusDto> {
    const user = await this.prisma.user.findFirstOrThrow({
      where: { id: userId, deletedAt: null },
      select: { aiAssistanceEnabled: true },
    });
    if (!this.env.AI_ENABLED)
      return { enabled: false, consented: user.aiAssistanceEnabled, remainingToday: null };
    return {
      enabled: true,
      consented: user.aiAssistanceEnabled,
      remainingToday: Math.max(0, this.env.AI_DAILY_REQUEST_CAP - (await this.used(userId))),
    };
  }

  /** Checks switch, consent and cap, then reserves one call. Returns before any data is read for the prompt. */
  private async admit(userId: string, feature: Feature): Promise<void> {
    if (!this.env.AI_ENABLED) {
      throw new DomainException(503, 'AI_DISABLED', 'AI assistance is not available on this server.');
    }
    const user = await this.prisma.user.findFirstOrThrow({
      where: { id: userId, deletedAt: null },
      select: { aiAssistanceEnabled: true },
    });
    if (!user.aiAssistanceEnabled) {
      throw new DomainException(
        403,
        'AI_CONSENT_REQUIRED',
        'Turn on AI assistance in Settings to use this. Nothing has been sent.',
      );
    }
    const event = await this.prisma.aiUsageEvent.create({ data: { userId, feature } });
    if ((await this.used(userId)) > this.env.AI_DAILY_REQUEST_CAP) {
      await this.prisma.aiUsageEvent.delete({ where: { id: event.id } });
      throw new DomainException(429, 'AI_CAP_REACHED', 'Daily AI limit reached. Try again tomorrow.');
    }
  }

  private async ask<S extends z.ZodType>(system: string, data: unknown, schema: S): Promise<z.infer<S>> {
    const signal = AbortSignal.timeout(this.env.AI_TIMEOUT_MS);
    let raw: string;
    try {
      raw = await this.provider.complete({ system, user: dataBlock(data), signal });
    } catch (e) {
      if (e instanceof AiProviderError && e.kind === 'timeout') {
        throw new DomainException(504, 'AI_TIMEOUT', 'The AI took too long to answer. Nothing was changed.');
      }
      throw new DomainException(
        502,
        'AI_UNAVAILABLE',
        'The AI service is unavailable right now. Nothing was changed.',
      );
    }
    const parsed = schema.safeParse(parseJson(raw));
    if (!parsed.success) throw badOutput();
    return parsed.data as z.infer<S>;
  }

  private done(userId: string, feature: Feature, decisionId?: string) {
    // Metadata is the feature name only: no prompts, no outputs, no user text.
    return this.audit.record({
      actorUserId: userId,
      resourceType: decisionId ? 'decision' : 'user',
      resourceId: decisionId ?? userId,
      action: 'ai.used',
      metadata: { feature },
    });
  }

  async structureDecision(userId: string, body: StructureDecisionRequest): Promise<StructuredDecisionDraft> {
    await this.admit(userId, 'structure-decision');
    const out = await this.ask(SYSTEM.structure, { description: body.text }, structuredDecisionOutputSchema);
    await this.done(userId, 'structure-decision');
    const seenNames = new Set<string>();
    const options = out.options.filter(
      (o) => !seenNames.has(o.toLowerCase()) && !!seenNames.add(o.toLowerCase()),
    );
    if (options.length < 2) throw badOutput();
    return { aiGenerated: true, title: out.title, category: out.category, options };
  }

  async suggestVariables(userId: string, decisionId: string): Promise<VariableSuggestionsDraft> {
    const d = await this.decisions.get(userId, decisionId);
    await this.admit(userId, 'suggest-variables');
    const out = await this.ask(
      SYSTEM.variables,
      {
        title: d.title,
        category: d.category,
        description: d.description,
        options: d.options.map((o) => o.name),
        existingFactors: d.factors.map((f) => f.name),
      },
      variableSuggestionsOutputSchema,
    );
    await this.done(userId, 'suggest-variables', decisionId);
    const existing = new Set(d.factors.map((f) => f.name.toLowerCase()));
    return {
      aiGenerated: true,
      factors: out.factors.filter((f) => !existing.has(f.name.toLowerCase())),
      missingQuestions: out.missingQuestions,
    };
  }

  async suggestReviewQuestions(userId: string, decisionId: string): Promise<ReviewQuestionsDraft> {
    const d = await this.decisions.get(userId, decisionId);
    await this.admit(userId, 'suggest-review-questions');
    const outcome = await this.prisma.decisionOutcome.findFirst({
      where: { decisionSpaceId: decisionId, supersededAt: null },
      select: { selectedOptionId: true, confidence: true },
    });
    // The rationale is deliberately not sent: it is the most personal text in the app.
    const out = await this.ask(
      SYSTEM.review,
      {
        title: d.title,
        category: d.category,
        options: d.options.map((o) => o.name),
        chosenOption: d.options.find((o) => o.id === outcome?.selectedOptionId)?.name ?? null,
        confidence: outcome?.confidence ?? null,
      },
      reviewQuestionsOutputSchema,
    );
    await this.done(userId, 'suggest-review-questions', decisionId);
    return { aiGenerated: true, questions: out.questions };
  }

  async explainSnapshot(userId: string, decisionId: string, snapshotId: string): Promise<ExplanationDraft> {
    const snap = await this.simulations.get(userId, decisionId, snapshotId);
    if (snap.status !== 'SUCCEEDED') {
      throw new DomainException(
        409,
        'SNAPSHOT_FAILED',
        'That calculation did not succeed, so there is nothing to explain.',
      );
    }
    const facts = flattenFacts(snap.result);
    if (facts.length === 0)
      throw new DomainException(409, 'SNAPSHOT_EMPTY', 'That calculation has no results to explain.');
    await this.admit(userId, 'explain-snapshot');
    const out = await this.ask(
      SYSTEM.explain,
      {
        model: snap.modelId,
        currency: snap.currency,
        option: snap.optionName,
        scenario: snap.scenarioName ?? 'Baseline',
        facts,
      },
      explanationOutputSchema,
    );
    const grounded = groundExplanation(out, facts);
    if (!grounded) throw badOutput();
    await this.done(userId, 'explain-snapshot', decisionId);
    const cited = new Set(grounded.claims.flatMap((c) => c.evidence));
    return {
      aiGenerated: true,
      summary: grounded.summary,
      claims: grounded.claims,
      droppedClaims: grounded.droppedClaims,
      facts: facts.filter((f) => cited.has(f.key)),
    };
  }
}
