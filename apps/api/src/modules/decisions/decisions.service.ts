import { Inject, Injectable, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import { Prisma, type DecisionSpace } from '@prisma/client';
import {
  getTemplateForCategory,
  type DecisionDto,
  type DecisionSummaryDto,
  type Page,
} from '@whatif/contracts';
import {
  DECISION_LIMITS,
  type CreateDecisionInput,
  type CreateFactorInput,
  type CreateOptionInput,
  type ListDecisionsQuery,
  type UpdateDecisionInput,
  type UpdateFactorInput,
  type UpdateOptionInput,
} from '@whatif/validation';
import { DomainException } from '../../common/http-exception.filter';
import { APP_ENV, type AppEnv } from '../../config/env';
import { AuditService } from '../../infrastructure/audit/audit.service';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { EntitlementsService } from '../entitlements/entitlements.service';
import { variableSeed } from '../inputs/inputs.service';
import { toDecisionDto, toSummaryDto } from './decisions.mapper';

const DAY_MS = 86_400_000;
const withChildren = {
  options: { where: { archivedAt: null }, orderBy: { sortOrder: 'asc' } },
  factors: { orderBy: { sortOrder: 'asc' } },
} satisfies Prisma.DecisionSpaceInclude;

const notFound = (what = 'Decision') => new DomainException(404, 'NOT_FOUND', `${what} not found.`);
const conflict = (what: string) =>
  new DomainException(
    409,
    'VERSION_CONFLICT',
    `${what} was changed elsewhere. Reload to see the latest version.`,
  );
const toDate = (v: string | null | undefined) => (v ? new Date(`${v}T00:00:00Z`) : v);

/**
 * Ownership rule: every query is scoped by `ownerUserId = userId`. A decision that belongs to someone else is
 * indistinguishable from one that does not exist (404), so IDs cannot be probed.
 */
@Injectable()
export class DecisionsService implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly entitlements: EntitlementsService,
    @Inject(APP_ENV) private readonly env: AppEnv,
  ) {}

  // ---------- helpers ----------

  private async owned(userId: string, id: string, opts: { includeDeleted?: boolean } = {}) {
    const d = await this.prisma.decisionSpace.findFirst({
      where: { id, ownerUserId: userId, ...(opts.includeDeleted ? {} : { deletedAt: null }) },
    });
    if (!d) throw notFound();
    return d;
  }

  /** Editable = owned, not deleted and not archived. */
  private async editable(userId: string, id: string) {
    const d = await this.owned(userId, id);
    if (d.status === 'ARCHIVED') {
      throw new DomainException(
        409,
        'DECISION_ARCHIVED',
        'This decision is archived. Restore it to make changes.',
      );
    }
    return d;
  }

  private async load(userId: string, id: string): Promise<DecisionDto> {
    const d = await this.prisma.decisionSpace.findFirst({
      where: { id, ownerUserId: userId, deletedAt: null },
      include: withChildren,
    });
    if (!d) throw notFound();
    return toDecisionDto(d);
  }

  private touch(tx: Prisma.TransactionClient, id: string) {
    return tx.decisionSpace.update({ where: { id }, data: { updatedAt: new Date() } });
  }

  private record(
    userId: string,
    id: string,
    action: string,
    metadata?: Prisma.InputJsonObject,
    tx?: Prisma.TransactionClient,
  ) {
    return this.audit.record(
      { actorUserId: userId, resourceType: 'decision', resourceId: id, action, metadata },
      tx,
    );
  }

  // ---------- decision aggregate ----------

  async create(userId: string, input: CreateDecisionInput): Promise<DecisionDto> {
    await this.entitlements.requireDecisionRoom(userId);
    // The template version is pinned here; later template versions never alter this decision.
    const template = getTemplateForCategory(input.category);
    const optionNames = input.options ?? template.defaultOptions.map((o) => o.name);
    const id = await this.prisma.$transaction(async (tx) => {
      const owner = await tx.user.findUniqueOrThrow({
        where: { id: userId },
        select: { preferredCurrency: true },
      });
      const d = await tx.decisionSpace.create({
        data: {
          ownerUserId: userId,
          title: input.title,
          description: input.description ?? '',
          category: input.category,
          targetDecisionDate: toDate(input.targetDecisionDate) ?? null,
          templateId: template.id,
          templateVersion: template.version,
          options: { create: optionNames.map((name, i) => ({ name, sortOrder: i })) },
        },
      });
      await tx.decisionVariable.createMany({
        data: variableSeed(d.id, template.variables, owner.preferredCurrency),
      });
      await this.record(
        userId,
        d.id,
        'decision.created',
        { category: input.category, templateId: template.id, templateVersion: template.version },
        tx,
      );
      return d.id;
    });
    return this.load(userId, id);
  }

  async list(userId: string, q: ListDecisionsQuery): Promise<Page<DecisionSummaryDto>> {
    const base: Prisma.DecisionSpaceWhereInput =
      q.view === 'deleted'
        ? { deletedAt: { not: null } }
        : q.view === 'archived'
          ? { deletedAt: null, status: 'ARCHIVED' }
          : { deletedAt: null, status: { not: 'ARCHIVED' } };
    const cursor = q.cursor ? this.decodeCursor(q.cursor) : null;
    const rows = await this.prisma.decisionSpace.findMany({
      where: {
        ownerUserId: userId,
        ...base,
        ...(cursor
          ? { OR: [{ updatedAt: { lt: cursor.at } }, { updatedAt: cursor.at, id: { lt: cursor.id } }] }
          : {}),
      },
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      take: q.limit + 1,
      include: { _count: { select: { options: { where: { archivedAt: null } } } } },
    });
    const page = rows.slice(0, q.limit);
    const last = page[page.length - 1];
    return {
      items: page.map(toSummaryDto),
      nextCursor: rows.length > q.limit && last ? this.encodeCursor(last) : null,
    };
  }

  get(userId: string, id: string) {
    return this.load(userId, id);
  }

  async update(userId: string, id: string, input: UpdateDecisionInput): Promise<DecisionDto> {
    await this.editable(userId, id);
    const { version, ...fields } = input;
    const result = await this.prisma.decisionSpace.updateMany({
      where: { id, ownerUserId: userId, deletedAt: null, version },
      data: {
        ...(fields.title !== undefined ? { title: fields.title } : {}),
        ...(fields.description !== undefined ? { description: fields.description } : {}),
        ...(fields.targetDecisionDate !== undefined
          ? { targetDecisionDate: toDate(fields.targetDecisionDate) }
          : {}),
        ...(fields.reviewAt !== undefined ? { reviewAt: toDate(fields.reviewAt) } : {}),
        version: { increment: 1 },
        updatedAt: new Date(),
      },
    });
    if (result.count !== 1) throw conflict('This decision');
    await this.record(userId, id, 'decision.updated', { fields: Object.keys(fields) });
    return this.load(userId, id);
  }

  /** DRAFT → ACTIVE. Requires at least two options so there is something to compare. */
  async activate(userId: string, id: string): Promise<DecisionDto> {
    const d = await this.editable(userId, id);
    if (d.status !== 'DRAFT')
      throw new DomainException(409, 'INVALID_TRANSITION', 'Only a draft decision can be activated.');
    const options = await this.prisma.decisionOption.count({
      where: { decisionSpaceId: id, archivedAt: null },
    });
    if (options < 2) {
      throw new DomainException(
        409,
        'NOT_READY',
        'Add at least two options before activating this decision.',
      );
    }
    await this.prisma.decisionSpace.update({
      where: { id },
      data: { status: 'ACTIVE', version: { increment: 1 } },
    });
    await this.record(userId, id, 'decision.activated');
    return this.load(userId, id);
  }

  async archive(userId: string, id: string): Promise<DecisionDto> {
    const d = await this.owned(userId, id);
    if (d.status === 'ARCHIVED')
      throw new DomainException(409, 'INVALID_TRANSITION', 'This decision is already archived.');
    await this.prisma.decisionSpace.update({
      where: { id },
      data: {
        status: 'ARCHIVED',
        statusBeforeArchive: d.status,
        archivedAt: new Date(),
        version: { increment: 1 },
      },
    });
    await this.record(userId, id, 'decision.archived');
    return this.load(userId, id);
  }

  /** Restores an archived decision to its previous status, or recovers a soft-deleted one within the retention window. */
  async restore(userId: string, id: string): Promise<DecisionDto> {
    const d = await this.owned(userId, id, { includeDeleted: true });
    // Coming back into the active set counts against the plan's active-decision limit.
    if (d.status !== 'ARCHIVED' || !d.deletedAt) await this.entitlements.requireDecisionRoom(userId);
    if (d.deletedAt) {
      await this.prisma.decisionSpace.update({
        where: { id },
        data: { deletedAt: null, version: { increment: 1 } },
      });
      await this.record(userId, id, 'decision.recovered');
    } else if (d.status === 'ARCHIVED') {
      await this.prisma.decisionSpace.update({
        where: { id },
        data: {
          status: d.statusBeforeArchive ?? 'DRAFT',
          statusBeforeArchive: null,
          archivedAt: null,
          version: { increment: 1 },
        },
      });
      await this.record(userId, id, 'decision.restored');
    } else {
      throw new DomainException(409, 'INVALID_TRANSITION', 'This decision is not archived or deleted.');
    }
    return this.load(userId, id);
  }

  /** Soft delete with a recovery window; permanent removal happens in purgeDeleted(). */
  async remove(userId: string, id: string): Promise<void> {
    await this.owned(userId, id);
    await this.prisma.decisionSpace.update({
      where: { id },
      data: { deletedAt: new Date(), version: { increment: 1 } },
    });
    await this.record(userId, id, 'decision.deleted');
  }

  async purgeDeleted(now = new Date()): Promise<number> {
    const cutoff = new Date(now.getTime() - this.env.DECISION_RETENTION_DAYS * DAY_MS);
    const doomed = await this.prisma.decisionSpace.findMany({
      where: { deletedAt: { lte: cutoff } },
      select: { id: true, ownerUserId: true },
    });
    for (const d of doomed) {
      await this.prisma.$transaction(async (tx) => {
        await tx.decisionSpace.delete({ where: { id: d.id } });
        await this.record(d.ownerUserId, d.id, 'decision.purged', undefined, tx);
      });
    }
    return doomed.length;
  }

  // ---------- options ----------

  async addOption(userId: string, decisionId: string, input: CreateOptionInput): Promise<DecisionDto> {
    await this.editable(userId, decisionId);
    await this.prisma.$transaction(async (tx) => {
      const active = await tx.decisionOption.findMany({
        where: { decisionSpaceId: decisionId, archivedAt: null },
        select: { sortOrder: true },
      });
      if (active.length >= DECISION_LIMITS.maxActiveOptions) {
        throw new DomainException(
          409,
          'LIMIT_REACHED',
          `A decision can have at most ${DECISION_LIMITS.maxActiveOptions} options.`,
        );
      }
      const sortOrder = active.reduce((m, o) => Math.max(m, o.sortOrder), -1) + 1;
      await tx.decisionOption.create({
        data: {
          decisionSpaceId: decisionId,
          name: input.name,
          description: input.description ?? '',
          sortOrder,
        },
      });
      await this.touch(tx, decisionId);
    });
    await this.record(userId, decisionId, 'option.added');
    return this.load(userId, decisionId);
  }

  async updateOption(
    userId: string,
    decisionId: string,
    optionId: string,
    input: UpdateOptionInput,
  ): Promise<DecisionDto> {
    await this.editable(userId, decisionId);
    const { version, ...fields } = input;
    await this.prisma.$transaction(async (tx) => {
      const res = await tx.decisionOption.updateMany({
        where: { id: optionId, decisionSpaceId: decisionId, archivedAt: null, version },
        data: { ...fields, version: { increment: 1 } },
      });
      if (res.count !== 1) {
        const exists = await tx.decisionOption.count({
          where: { id: optionId, decisionSpaceId: decisionId, archivedAt: null },
        });
        throw exists ? conflict('This option') : notFound('Option');
      }
      await this.touch(tx, decisionId);
    });
    await this.record(userId, decisionId, 'option.updated');
    return this.load(userId, decisionId);
  }

  /** "Delete" archives the option so history that references it stays intact. */
  async archiveOption(userId: string, decisionId: string, optionId: string): Promise<DecisionDto> {
    const d = await this.editable(userId, decisionId);
    if (d.selectedOptionId === optionId) {
      throw new DomainException(
        409,
        'OPTION_SELECTED',
        'This option is the recorded choice. Reopen the decision before removing it.',
      );
    }
    await this.prisma.$transaction(async (tx) => {
      const active = await tx.decisionOption.findMany({
        where: { decisionSpaceId: decisionId, archivedAt: null },
        select: { id: true },
      });
      if (!active.some((o) => o.id === optionId)) throw notFound('Option');
      if (d.status !== 'DRAFT' && active.length <= 2) {
        throw new DomainException(
          409,
          'MIN_OPTIONS',
          'An active decision needs at least two options. Add another before removing this one.',
        );
      }
      await tx.decisionOption.update({
        where: { id: optionId },
        data: { archivedAt: new Date(), version: { increment: 1 } },
      });
      await this.touch(tx, decisionId);
    });
    await this.record(userId, decisionId, 'option.archived');
    return this.load(userId, decisionId);
  }

  async reorderOptions(userId: string, decisionId: string, ids: string[]): Promise<DecisionDto> {
    await this.editable(userId, decisionId);
    await this.prisma.$transaction(async (tx) => {
      const active = await tx.decisionOption.findMany({
        where: { decisionSpaceId: decisionId, archivedAt: null },
        select: { id: true },
      });
      this.assertSameSet(
        ids,
        active.map((o) => o.id),
      );
      await Promise.all(
        ids.map((id, i) => tx.decisionOption.update({ where: { id }, data: { sortOrder: i } })),
      );
      await this.touch(tx, decisionId);
    });
    return this.load(userId, decisionId);
  }

  // ---------- factors ----------

  async addFactor(userId: string, decisionId: string, input: CreateFactorInput): Promise<DecisionDto> {
    await this.editable(userId, decisionId);
    await this.prisma.$transaction(async (tx) => {
      const existing = await tx.decisionFactor.findMany({
        where: { decisionSpaceId: decisionId },
        select: { sortOrder: true },
      });
      if (existing.length >= DECISION_LIMITS.maxFactors) {
        throw new DomainException(
          409,
          'LIMIT_REACHED',
          `A decision can have at most ${DECISION_LIMITS.maxFactors} factors.`,
        );
      }
      const sortOrder = existing.reduce((m, f) => Math.max(m, f.sortOrder), -1) + 1;
      await tx.decisionFactor.create({
        data: {
          decisionSpaceId: decisionId,
          name: input.name,
          description: input.description ?? '',
          factorType: input.factorType ?? 'QUALITATIVE',
          weight: input.weight ?? null,
          direction: input.direction ?? null,
          sortOrder,
        },
      });
      await this.touch(tx, decisionId);
    });
    await this.record(userId, decisionId, 'factor.added');
    return this.load(userId, decisionId);
  }

  async updateFactor(
    userId: string,
    decisionId: string,
    factorId: string,
    input: UpdateFactorInput,
  ): Promise<DecisionDto> {
    await this.editable(userId, decisionId);
    const { version, ...fields } = input;
    await this.prisma.$transaction(async (tx) => {
      const res = await tx.decisionFactor.updateMany({
        where: { id: factorId, decisionSpaceId: decisionId, version },
        data: { ...fields, version: { increment: 1 } },
      });
      if (res.count !== 1) {
        const exists = await tx.decisionFactor.count({
          where: { id: factorId, decisionSpaceId: decisionId },
        });
        throw exists ? conflict('This factor') : notFound('Factor');
      }
      await this.touch(tx, decisionId);
    });
    await this.record(userId, decisionId, 'factor.updated');
    return this.load(userId, decisionId);
  }

  async removeFactor(userId: string, decisionId: string, factorId: string): Promise<DecisionDto> {
    await this.editable(userId, decisionId);
    await this.prisma.$transaction(async (tx) => {
      const res = await tx.decisionFactor.deleteMany({
        where: { id: factorId, decisionSpaceId: decisionId },
      });
      if (res.count !== 1) throw notFound('Factor');
      await this.touch(tx, decisionId);
    });
    await this.record(userId, decisionId, 'factor.removed');
    return this.load(userId, decisionId);
  }

  async reorderFactors(userId: string, decisionId: string, ids: string[]): Promise<DecisionDto> {
    await this.editable(userId, decisionId);
    await this.prisma.$transaction(async (tx) => {
      const all = await tx.decisionFactor.findMany({
        where: { decisionSpaceId: decisionId },
        select: { id: true },
      });
      this.assertSameSet(
        ids,
        all.map((f) => f.id),
      );
      await Promise.all(
        ids.map((id, i) => tx.decisionFactor.update({ where: { id }, data: { sortOrder: i } })),
      );
      await this.touch(tx, decisionId);
    });
    return this.load(userId, decisionId);
  }

  // ---------- internals ----------

  private assertSameSet(requested: string[], actual: string[]) {
    const a = new Set(actual);
    if (requested.length !== a.size || !requested.every((id) => a.has(id))) {
      throw new DomainException(409, 'INVALID_REORDER', 'The list changed. Reload and try again.');
    }
  }

  private encodeCursor(d: Pick<DecisionSpace, 'updatedAt' | 'id'>) {
    return Buffer.from(`${d.updatedAt.getTime()}_${d.id}`).toString('base64url');
  }

  private decodeCursor(cursor: string): { at: Date; id: string } {
    const [ms, id] = Buffer.from(cursor, 'base64url').toString().split('_');
    const at = new Date(Number(ms));
    if (!ms || !id || Number.isNaN(at.getTime()))
      throw new DomainException(400, 'INVALID_CURSOR', 'Invalid page cursor.');
    return { at, id };
  }

  onModuleInit() {
    if (this.env.NODE_ENV === 'test') return;
    this.timer = setInterval(() => void this.purgeDeleted().catch(() => undefined), 6 * 3_600_000);
    this.timer.unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }
}
