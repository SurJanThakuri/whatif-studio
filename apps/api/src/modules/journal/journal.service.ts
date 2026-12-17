import { Injectable } from '@nestjs/common';
import { Prisma, type ActionItem, type DecisionOutcome } from '@prisma/client';
import {
  JOURNAL_LIMITS,
  type ActionDto,
  type ActionsResponse,
  type ApiFieldError,
  type ExpectationDto,
  type OutcomeDto,
  type OutcomeResponse,
  type ReviewDto,
  type ReviewValueDto,
  type ReviewsResponse,
} from '@whatif/contracts';
import { decimalDifference, metricsFor, readMetric } from '@whatif/decision-engine';
import type {
  CreateActionInput,
  CreateReviewInput,
  PutOutcomeInput,
  UpdateActionInput,
} from '@whatif/validation';
import { DomainException } from '../../common/http-exception.filter';
import { ValidationFailedException } from '../../common/validation-failed.exception';
import { AuditService } from '../../infrastructure/audit/audit.service';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';

const notFound = (what = 'Decision') => new DomainException(404, 'NOT_FOUND', `${what} not found.`);
const conflict = (what: string) =>
  new DomainException(
    409,
    'VERSION_CONFLICT',
    `${what} was changed elsewhere. Reload to see the latest version.`,
  );
const fail = (path: string, code: string, message: string) =>
  new ValidationFailedException([{ path, code, message } satisfies ApiFieldError]);

const today = () => new Date().toISOString().slice(0, 10);
const asDate = (s: string) => new Date(`${s}T00:00:00.000Z`);
const dayOf = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

@Injectable()
export class JournalService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  // ---------- access ----------

  private async owned(userId: string, id: string) {
    const d = await this.prisma.decisionSpace.findFirst({
      where: { id, ownerUserId: userId, deletedAt: null },
    });
    if (!d) throw notFound();
    return d;
  }

  private async editable(userId: string, id: string) {
    const d = await this.owned(userId, id);
    if (d.status === 'ARCHIVED')
      throw new DomainException(
        409,
        'DECISION_ARCHIVED',
        'This decision is archived. Restore it to make changes.',
      );
    return d;
  }

  private record(
    userId: string,
    id: string,
    action: string,
    tx: Prisma.TransactionClient,
    metadata?: Prisma.InputJsonObject,
  ) {
    return this.audit.record(
      { actorUserId: userId, resourceType: 'decision', resourceId: id, action, metadata },
      tx,
    );
  }

  // ---------- outcome ----------

  private async toOutcomeDto(o: DecisionOutcome): Promise<OutcomeDto> {
    const [option, scenario, head] = await Promise.all([
      this.prisma.decisionOption.findUnique({ where: { id: o.selectedOptionId }, select: { name: true } }),
      o.basisScenarioId
        ? this.prisma.scenario.findUnique({ where: { id: o.basisScenarioId }, select: { name: true } })
        : null,
      o.basisRunId
        ? this.prisma.scenarioSnapshot.findFirst({
            where: { decisionSpaceId: o.decisionSpaceId, runId: o.basisRunId },
            select: { calculatedAt: true },
          })
        : null,
    ]);
    return {
      id: o.id,
      selectedOptionId: o.selectedOptionId,
      selectedOptionName: option?.name ?? '',
      rationale: o.rationale,
      confidence: o.confidence,
      decidedAt: dayOf(o.decidedAt)!,
      reviewAt: dayOf(o.reviewAt),
      basis:
        o.basisRunId && head
          ? {
              scenarioId: o.basisScenarioId,
              scenarioName: scenario?.name ?? null,
              runId: o.basisRunId,
              calculatedAt: head.calculatedAt.toISOString(),
            }
          : null,
      version: o.version,
      createdAt: o.createdAt.toISOString(),
      supersededAt: o.supersededAt?.toISOString() ?? null,
    };
  }

  /** What the original calculation said about the chosen option, as exact numbers. */
  private async expectationOf(o: DecisionOutcome): Promise<ExpectationDto[]> {
    if (!o.basisRunId) return [];
    const snaps = await this.prisma.scenarioSnapshot.findMany({
      where: { decisionSpaceId: o.decisionSpaceId, runId: o.basisRunId, status: 'SUCCEEDED' },
    });
    const snap =
      snaps.find((s) => s.optionId === o.selectedOptionId) ?? snaps.find((s) => s.optionId === null);
    if (!snap) return [];
    return metricsFor(snap.modelId, snap.resultJson).flatMap((m) => {
      const value = readMetric(snap.resultJson, m.key);
      return value === null ? [] : [{ metricKey: m.key, label: m.label, value }];
    });
  }

  async getOutcome(userId: string, id: string): Promise<OutcomeResponse> {
    await this.owned(userId, id);
    const rows = await this.prisma.decisionOutcome.findMany({
      where: { decisionSpaceId: id },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    const current = rows.find((r) => r.supersededAt === null) ?? null;
    return {
      outcome: current ? await this.toOutcomeDto(current) : null,
      expectation: current ? await this.expectationOf(current) : [],
      history: await Promise.all(
        rows.filter((r) => r.supersededAt !== null).map((r) => this.toOutcomeDto(r)),
      ),
    };
  }

  async putOutcome(userId: string, id: string, input: PutOutcomeInput): Promise<OutcomeResponse> {
    const d = await this.editable(userId, id);
    if (d.status === 'DRAFT')
      throw new DomainException(
        409,
        'NOT_READY',
        'Activate this decision (at least two options) before recording a choice.',
      );
    if (input.decidedAt > today())
      throw fail('decidedAt', 'INVALID', 'The decision date can’t be in the future.');
    if (input.reviewAt && input.reviewAt < input.decidedAt)
      throw fail('reviewAt', 'INVALID', 'The review date can’t be before the decision date.');
    const option = await this.prisma.decisionOption.findFirst({
      where: { id: input.selectedOptionId, decisionSpaceId: id, archivedAt: null },
      select: { id: true },
    });
    if (!option) throw fail('selectedOptionId', 'NOT_FOUND', 'Choose one of this decision’s options.');
    const scenarioId = input.basisScenarioId ?? null;
    if (scenarioId) {
      const sc = await this.prisma.scenario.findFirst({ where: { id: scenarioId, decisionSpaceId: id } });
      if (!sc) throw fail('basisScenarioId', 'NOT_FOUND', 'That scenario doesn’t exist on this decision.');
    }

    await this.prisma.$transaction(async (tx) => {
      const head = await tx.scenarioSnapshot.findFirst({
        where: { decisionSpaceId: id, scenarioId, status: 'SUCCEEDED' },
        orderBy: [{ calculatedAt: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
        select: { runId: true },
      });
      const current = await tx.decisionOutcome.findFirst({
        where: { decisionSpaceId: id, supersededAt: null },
      });
      const data = {
        selectedOptionId: input.selectedOptionId,
        rationale: input.rationale,
        confidence: input.confidence ?? null,
        decidedAt: asDate(input.decidedAt),
        reviewAt: input.reviewAt ? asDate(input.reviewAt) : null,
        basisScenarioId: scenarioId,
        basisRunId: head?.runId ?? null,
      };
      if (current) {
        if (input.expectedVersion !== current.version) throw conflict('The recorded choice');
        const res = await tx.decisionOutcome.updateMany({
          where: { id: current.id, version: current.version, supersededAt: null },
          data: { ...data, version: { increment: 1 }, updatedAt: new Date() },
        });
        if (res.count !== 1) throw conflict('The recorded choice');
      } else {
        if (input.expectedVersion !== null) throw conflict('The recorded choice');
        try {
          await tx.decisionOutcome.create({ data: { decisionSpaceId: id, ...data } });
        } catch (e) {
          if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')
            throw conflict('The recorded choice');
          throw e;
        }
      }
      const res = await tx.decisionSpace.updateMany({
        where: { id, status: { in: ['ACTIVE', 'DECIDED'] } },
        data: {
          status: 'DECIDED',
          selectedOptionId: input.selectedOptionId,
          reviewAt: data.reviewAt,
          version: { increment: 1 },
          updatedAt: new Date(),
        },
      });
      if (res.count !== 1) throw conflict('This decision');
      // no rationale, only whether a value was set
      await this.record(userId, id, current ? 'outcome.updated' : 'outcome.recorded', tx, {
        confidenceSet: input.confidence != null,
        hasBasis: head !== null,
      });
    });
    return this.getOutcome(userId, id);
  }

  /** Makes the decision active again. The recorded choice stays as history; its reviews stay linked to it. */
  async reopen(userId: string, id: string): Promise<OutcomeResponse> {
    const d = await this.editable(userId, id);
    if (d.status !== 'DECIDED')
      throw new DomainException(409, 'INVALID_TRANSITION', 'Only a decided decision can be reopened.');
    await this.prisma.$transaction(async (tx) => {
      await tx.decisionOutcome.updateMany({
        where: { decisionSpaceId: id, supersededAt: null },
        data: { supersededAt: new Date() },
      });
      await tx.decisionSpace.update({
        where: { id },
        data: { status: 'ACTIVE', selectedOptionId: null, version: { increment: 1 } },
      });
      await this.record(userId, id, 'outcome.reopened', tx);
    });
    return this.getOutcome(userId, id);
  }

  // ---------- actions ----------

  private toActionDto(a: ActionItem): ActionDto {
    return {
      id: a.id,
      title: a.title,
      description: a.description,
      dueAt: dayOf(a.dueAt),
      status: a.status,
      version: a.version,
      createdAt: a.createdAt.toISOString(),
      completedAt: a.completedAt?.toISOString() ?? null,
    };
  }

  async listActions(userId: string, id: string): Promise<ActionsResponse> {
    await this.owned(userId, id);
    const rows = await this.prisma.actionItem.findMany({
      where: { decisionSpaceId: id },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    return { actions: rows.map((r) => this.toActionDto(r)) };
  }

  async createAction(userId: string, id: string, input: CreateActionInput): Promise<ActionDto> {
    await this.editable(userId, id);
    return this.prisma.$transaction(async (tx) => {
      const count = await tx.actionItem.count({ where: { decisionSpaceId: id } });
      if (count >= JOURNAL_LIMITS.maxActions)
        throw new DomainException(
          409,
          'LIMIT_REACHED',
          `A decision can have at most ${JOURNAL_LIMITS.maxActions} actions.`,
        );
      const a = await tx.actionItem.create({
        data: {
          decisionSpaceId: id,
          title: input.title,
          description: input.description,
          dueAt: input.dueAt ? asDate(input.dueAt) : null,
        },
      });
      await this.record(userId, id, 'action.created', tx);
      return this.toActionDto(a);
    });
  }

  async updateAction(
    userId: string,
    id: string,
    actionId: string,
    input: UpdateActionInput,
  ): Promise<ActionDto> {
    await this.editable(userId, id);
    return this.prisma.$transaction(async (tx) => {
      const current = await tx.actionItem.findFirst({ where: { id: actionId, decisionSpaceId: id } });
      if (!current) throw notFound('Action');
      const status = input.status ?? current.status;
      const res = await tx.actionItem.updateMany({
        where: { id: actionId, decisionSpaceId: id, version: input.version },
        data: {
          ...(input.title !== undefined ? { title: input.title } : {}),
          ...(input.description !== undefined ? { description: input.description } : {}),
          ...(input.dueAt !== undefined ? { dueAt: input.dueAt ? asDate(input.dueAt) : null } : {}),
          status,
          // completion time follows the status, never the client
          completedAt:
            status === 'DONE' ? (current.status === 'DONE' ? current.completedAt : new Date()) : null,
          version: { increment: 1 },
          updatedAt: new Date(),
        },
      });
      if (res.count !== 1) throw conflict('This action');
      await this.record(userId, id, 'action.updated', tx, { status });
      return this.toActionDto(await tx.actionItem.findUniqueOrThrow({ where: { id: actionId } }));
    });
  }

  async deleteAction(userId: string, id: string, actionId: string, version: number): Promise<void> {
    await this.editable(userId, id);
    await this.prisma.$transaction(async (tx) => {
      const res = await tx.actionItem.deleteMany({ where: { id: actionId, decisionSpaceId: id, version } });
      if (res.count !== 1) {
        const exists = await tx.actionItem.findFirst({ where: { id: actionId, decisionSpaceId: id } });
        throw exists ? conflict('This action') : notFound('Action');
      }
      await this.record(userId, id, 'action.deleted', tx);
    });
  }

  // ---------- reviews ----------

  private toReviewDto(r: {
    id: string;
    outcomeId: string | null;
    reviewedAt: Date;
    narrative: string;
    whatWentWell: string;
    whatChanged: string;
    lessonsLearned: string;
    actualValues: Prisma.JsonValue;
    createdAt: Date;
  }): ReviewDto {
    return {
      id: r.id,
      outcomeId: r.outcomeId,
      reviewedAt: dayOf(r.reviewedAt)!,
      narrative: r.narrative,
      whatWentWell: r.whatWentWell,
      whatChanged: r.whatChanged,
      lessonsLearned: r.lessonsLearned,
      actualValues: r.actualValues as unknown as ReviewValueDto[],
      createdAt: r.createdAt.toISOString(),
    };
  }

  async listReviews(userId: string, id: string): Promise<ReviewsResponse> {
    await this.owned(userId, id);
    const rows = await this.prisma.decisionReview.findMany({
      where: { decisionSpaceId: id },
      orderBy: [{ reviewedAt: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
    });
    return { reviews: rows.map((r) => this.toReviewDto(r)) };
  }

  /**
   * Appends a historical record. The comparison copies the expectation from the original snapshot into the review,
   * so neither the snapshot nor the assumptions are touched and the review stays meaningful on its own.
   */
  async createReview(userId: string, id: string, input: CreateReviewInput): Promise<ReviewDto> {
    const d = await this.editable(userId, id);
    const current = await this.prisma.decisionOutcome.findFirst({
      where: { decisionSpaceId: id, supersededAt: null },
    });
    if (d.status !== 'DECIDED' || !current)
      throw new DomainException(
        409,
        'NOT_DECIDED',
        'Record the choice you made before reviewing how it went.',
      );
    const reviewedAt = input.reviewedAt ?? today();
    if (reviewedAt > today())
      throw new ValidationFailedException([
        { path: 'reviewedAt', code: 'INVALID', message: 'The review date can’t be in the future.' },
      ]);

    const expectation = new Map((await this.expectationOf(current)).map((e) => [e.metricKey, e]));
    const errors: ApiFieldError[] = [];
    const seen = new Set<string>();
    const values: ReviewValueDto[] = [];
    input.actualValues.forEach((v, i) => {
      const exp = expectation.get(v.metricKey);
      if (!exp)
        return void errors.push({
          path: `actualValues.${i}.metricKey`,
          code: 'NOT_FOUND',
          message: 'There is no original projection for that measure.',
        });
      if (seen.has(v.metricKey))
        return void errors.push({
          path: `actualValues.${i}.metricKey`,
          code: 'DUPLICATE',
          message: 'Each measure can be entered once.',
        });
      seen.add(v.metricKey);
      values.push({
        metricKey: v.metricKey,
        label: exp.label,
        expected: exp.value,
        actual: v.actual,
        difference: decimalDifference(v.actual, exp.value),
      });
    });
    if (errors.length) throw new ValidationFailedException(errors);

    return this.prisma.$transaction(async (tx) => {
      const r = await tx.decisionReview.create({
        data: {
          decisionSpaceId: id,
          outcomeId: current.id,
          reviewedAt: asDate(reviewedAt),
          narrative: input.narrative,
          whatWentWell: input.whatWentWell,
          whatChanged: input.whatChanged,
          lessonsLearned: input.lessonsLearned,
          actualValues: values as unknown as Prisma.InputJsonValue,
        },
      });
      await this.record(userId, id, 'review.created', tx, { values: values.length });
      return this.toReviewDto(r);
    });
  }
}
