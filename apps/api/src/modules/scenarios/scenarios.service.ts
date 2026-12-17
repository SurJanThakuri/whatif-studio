import { Injectable } from '@nestjs/common';
import { Prisma, type Scenario } from '@prisma/client';
import {
  SCENARIO_LIMITS,
  type AssumptionValue,
  type ResetItemDto,
  type ResetResultDto,
  type ScenarioDto,
  type ScenarioListDto,
  type ScenarioResponse,
} from '@whatif/contracts';
import type {
  CreateScenarioInput,
  DuplicateScenarioInput,
  ResetScenarioInput,
  UpdateScenarioInput,
} from '@whatif/validation';
import { DomainException } from '../../common/http-exception.filter';
import { AuditService } from '../../infrastructure/audit/audit.service';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { EntitlementsService } from '../entitlements/entitlements.service';
import { InputsService } from '../inputs/inputs.service';

const notFound = new DomainException(404, 'NOT_FOUND', 'Scenario not found.');
const conflict = () =>
  new DomainException(
    409,
    'VERSION_CONFLICT',
    'This scenario was changed elsewhere. Reload to see the latest version.',
  );
const archivedError = () =>
  new DomainException(409, 'SCENARIO_ARCHIVED', 'This scenario is archived. Restore it to make changes.');

/** Overrides that still refer to a live input and a live option. */
const liveOverride = (scenarioIds: string[]): Prisma.DecisionAssumptionWhereInput => ({
  scenarioId: { in: scenarioIds },
  variable: { archivedAt: null },
  OR: [{ optionId: null }, { option: { archivedAt: null } }],
});

const toDto = (s: Scenario, overrideCount: number): ScenarioDto => ({
  id: s.id,
  name: s.name,
  description: s.description,
  status: s.status,
  copiedFromScenarioId: s.copiedFromScenarioId,
  overrideCount,
  version: s.version,
  createdAt: s.createdAt.toISOString(),
  updatedAt: s.updatedAt.toISOString(),
  archivedAt: s.archivedAt?.toISOString() ?? null,
});

@Injectable()
export class ScenariosService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly inputs: InputsService,
    private readonly entitlements: EntitlementsService,
  ) {}

  // ---------- access ----------

  private async ownedDecision(userId: string, id: string) {
    const d = await this.prisma.decisionSpace.findFirst({
      where: { id, ownerUserId: userId, deletedAt: null },
      select: { id: true },
    });
    if (!d) throw new DomainException(404, 'NOT_FOUND', 'Decision not found.');
  }

  /** Writes need a decision that is owned, not archived and pinned to its template. */
  private async editableDecision(userId: string, id: string) {
    await this.inputs.requireEditable(userId, id);
  }

  private async find(tx: Prisma.TransactionClient | PrismaService, decisionId: string, scenarioId: string) {
    const s = await tx.scenario.findFirst({ where: { id: scenarioId, decisionSpaceId: decisionId } });
    if (!s) throw notFound;
    return s;
  }

  private async counts(
    tx: Prisma.TransactionClient | PrismaService,
    scenarios: readonly Scenario[],
  ): Promise<Map<string, number>> {
    if (scenarios.length === 0) return new Map();
    const groups = await tx.decisionAssumption.groupBy({
      by: ['scenarioId'],
      where: liveOverride(scenarios.map((s) => s.id)),
      _count: { _all: true },
    });
    return new Map(groups.map((g) => [g.scenarioId!, g._count._all]));
  }

  private async dto(tx: Prisma.TransactionClient | PrismaService, s: Scenario): Promise<ScenarioDto> {
    return toDto(s, (await this.counts(tx, [s])).get(s.id) ?? 0);
  }

  private record(
    userId: string,
    id: string,
    action: string,
    metadata: Prisma.InputJsonObject,
    tx: Prisma.TransactionClient,
  ) {
    return this.audit.record(
      { actorUserId: userId, resourceType: 'decision', resourceId: id, action, metadata },
      tx,
    );
  }

  private async assertRoom(tx: Prisma.TransactionClient, decisionId: string) {
    const active = await tx.scenario.count({ where: { decisionSpaceId: decisionId, status: 'ACTIVE' } });
    if (active >= SCENARIO_LIMITS.maxActive)
      throw new DomainException(
        409,
        'LIMIT_REACHED',
        `A decision can have at most ${SCENARIO_LIMITS.maxActive} active scenarios. Archive or delete one first.`,
      );
  }

  // ---------- reads ----------

  async list(userId: string, id: string): Promise<ScenarioListDto> {
    await this.ownedDecision(userId, id);
    const rows = await this.prisma.scenario.findMany({
      where: { decisionSpaceId: id },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    const counts = await this.counts(this.prisma, rows);
    return { scenarios: rows.map((s) => toDto(s, counts.get(s.id) ?? 0)) };
  }

  async get(userId: string, id: string, scenarioId: string): Promise<ScenarioResponse> {
    await this.ownedDecision(userId, id);
    return { scenario: await this.dto(this.prisma, await this.find(this.prisma, id, scenarioId)) };
  }

  // ---------- writes ----------

  async create(userId: string, id: string, input: CreateScenarioInput): Promise<ScenarioResponse> {
    await this.editableDecision(userId, id);
    await this.entitlements.requireScenarioRoom(userId, id);
    return this.prisma.$transaction(async (tx) => {
      await this.assertRoom(tx, id);
      const s = await tx.scenario.create({
        data: { decisionSpaceId: id, name: input.name, description: input.description ?? '' },
      });
      await this.record(userId, id, 'scenario.created', { scenarioId: s.id }, tx);
      return { scenario: toDto(s, 0) };
    });
  }

  async update(
    userId: string,
    id: string,
    scenarioId: string,
    input: UpdateScenarioInput,
  ): Promise<ScenarioResponse> {
    await this.editableDecision(userId, id);
    return this.prisma.$transaction(async (tx) => {
      const current = await this.find(tx, id, scenarioId);
      if (current.status === 'ARCHIVED') throw archivedError();
      const res = await tx.scenario.updateMany({
        where: { id: scenarioId, decisionSpaceId: id, status: 'ACTIVE', version: input.version },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.description !== undefined ? { description: input.description } : {}),
          version: { increment: 1 },
          updatedAt: new Date(),
        },
      });
      if (res.count !== 1) throw conflict();
      await this.record(userId, id, 'scenario.updated', { scenarioId }, tx);
      return { scenario: await this.dto(tx, await this.find(tx, id, scenarioId)) };
    });
  }

  /**
   * A copy starts with the source's current overrides. It does not inherit from the source afterwards, and it
   * shares nothing with it: no snapshot, no row. Values it does not override still follow the baseline.
   */
  async duplicate(
    userId: string,
    id: string,
    scenarioId: string,
    input: DuplicateScenarioInput,
  ): Promise<ScenarioResponse> {
    await this.editableDecision(userId, id);
    await this.entitlements.requireScenarioRoom(userId, id);
    return this.prisma.$transaction(async (tx) => {
      const source = await this.find(tx, id, scenarioId);
      await this.assertRoom(tx, id);
      const name = (input.name ?? `${source.name} (copy)`).slice(0, SCENARIO_LIMITS.nameMax);
      const copy = await tx.scenario.create({
        data: {
          decisionSpaceId: id,
          name,
          description: source.description,
          copiedFromScenarioId: source.id,
        },
      });
      const rows = await tx.decisionAssumption.findMany({ where: { decisionSpaceId: id, scenarioId } });
      await tx.decisionAssumption.createMany({
        data: rows.map((r) => ({
          decisionSpaceId: id,
          variableId: r.variableId,
          optionId: r.optionId,
          scenarioId: copy.id,
          status: r.status,
          valueJson: r.valueJson === null ? Prisma.DbNull : (r.valueJson as Prisma.InputJsonValue),
          sourceDescription: r.sourceDescription,
          notes: r.notes,
        })),
      });
      await this.record(userId, id, 'scenario.duplicated', { scenarioId: copy.id, from: source.id }, tx);
      return { scenario: await this.dto(tx, copy) };
    });
  }

  async archive(userId: string, id: string, scenarioId: string, version: number): Promise<ScenarioResponse> {
    await this.editableDecision(userId, id);
    return this.prisma.$transaction(async (tx) => {
      const current = await this.find(tx, id, scenarioId);
      if (current.status === 'ARCHIVED' && current.version !== version) throw conflict();
      if (current.status === 'ARCHIVED') return { scenario: await this.dto(tx, current) };
      const res = await tx.scenario.updateMany({
        where: { id: scenarioId, status: 'ACTIVE', version },
        data: {
          status: 'ARCHIVED',
          archivedAt: new Date(),
          version: { increment: 1 },
          updatedAt: new Date(),
        },
      });
      if (res.count !== 1) throw conflict();
      await this.record(userId, id, 'scenario.archived', { scenarioId }, tx);
      return { scenario: await this.dto(tx, await this.find(tx, id, scenarioId)) };
    });
  }

  async restore(userId: string, id: string, scenarioId: string, version: number): Promise<ScenarioResponse> {
    await this.editableDecision(userId, id);
    await this.entitlements.requireScenarioRoom(userId, id);
    return this.prisma.$transaction(async (tx) => {
      const current = await this.find(tx, id, scenarioId);
      if (current.status === 'ACTIVE' && current.version !== version) throw conflict();
      if (current.status === 'ACTIVE') return { scenario: await this.dto(tx, current) };
      await this.assertRoom(tx, id);
      const res = await tx.scenario.updateMany({
        where: { id: scenarioId, status: 'ARCHIVED', version },
        data: { status: 'ACTIVE', archivedAt: null, version: { increment: 1 }, updatedAt: new Date() },
      });
      if (res.count !== 1) throw conflict();
      await this.record(userId, id, 'scenario.restored', { scenarioId }, tx);
      return { scenario: await this.dto(tx, await this.find(tx, id, scenarioId)) };
    });
  }

  /** Permanent: removes the scenario, its overrides and its calculation history. The baseline is untouched. */
  async remove(userId: string, id: string, scenarioId: string, version: number): Promise<void> {
    await this.editableDecision(userId, id);
    await this.prisma.$transaction(async (tx) => {
      await this.find(tx, id, scenarioId);
      const used = await tx.decisionOutcome.count({
        where: { decisionSpaceId: id, basisScenarioId: scenarioId },
      });
      if (used > 0)
        throw new DomainException(
          409,
          'SCENARIO_IN_USE',
          'This scenario’s calculation is the recorded basis of a decision. Archive it instead so that history stays intact.',
        );
      const res = await tx.scenario.deleteMany({ where: { id: scenarioId, decisionSpaceId: id, version } });
      if (res.count !== 1) throw conflict();
      await this.record(userId, id, 'scenario.deleted', { scenarioId }, tx);
    });
  }

  /**
   * Replaces ALL of the scenario's overrides: with nothing (so every value follows the baseline again) or with
   * copies of another scenario's overrides. dryRun reports exactly what would be thrown away and changes nothing.
   */
  async reset(
    userId: string,
    id: string,
    scenarioId: string,
    input: ResetScenarioInput,
  ): Promise<ResetResultDto> {
    await this.editableDecision(userId, id);
    return this.prisma.$transaction(async (tx) => {
      const current = await this.find(tx, id, scenarioId);
      if (current.status === 'ARCHIVED') throw archivedError();
      if (current.version !== input.version) throw conflict();
      if (input.source.type === 'SCENARIO' && input.source.scenarioId === scenarioId)
        throw new DomainException(409, 'INVALID_RESET', 'A scenario can’t be reset to itself.');
      const source =
        input.source.type === 'SCENARIO' ? await this.find(tx, id, input.source.scenarioId) : null;

      const existing = await tx.decisionAssumption.findMany({
        where: { ...liveOverride([scenarioId]), decisionSpaceId: id },
        include: {
          variable: { select: { label: true, sortOrder: true } },
          option: { select: { name: true } },
        },
        orderBy: [{ variable: { sortOrder: 'asc' } }, { createdAt: 'asc' }],
      });
      const replaced: ResetItemDto[] = existing.map((r) => ({
        variableId: r.variableId,
        variableLabel: r.variable.label,
        optionId: r.optionId,
        optionName: r.option?.name ?? null,
        status: r.status,
        value: (r.valueJson as AssumptionValue | null) ?? null,
      }));
      const incoming = source
        ? await tx.decisionAssumption.findMany({ where: { decisionSpaceId: id, scenarioId: source.id } })
        : [];
      const overridesAfter = source
        ? await tx.decisionAssumption.count({ where: liveOverride([source.id]) })
        : 0;

      if (input.dryRun)
        return { dryRun: true, replaced, overridesAfter, scenario: await this.dto(tx, current) };

      const res = await tx.scenario.updateMany({
        where: { id: scenarioId, status: 'ACTIVE', version: input.version },
        data: { version: { increment: 1 }, updatedAt: new Date() },
      });
      if (res.count !== 1) throw conflict();
      await tx.decisionAssumption.deleteMany({ where: { decisionSpaceId: id, scenarioId } });
      if (incoming.length)
        await tx.decisionAssumption.createMany({
          data: incoming.map((r) => ({
            decisionSpaceId: id,
            variableId: r.variableId,
            optionId: r.optionId,
            scenarioId,
            status: r.status,
            valueJson: r.valueJson === null ? Prisma.DbNull : (r.valueJson as Prisma.InputJsonValue),
            sourceDescription: r.sourceDescription,
            notes: r.notes,
          })),
        });
      await this.record(
        userId,
        id,
        'scenario.reset',
        { scenarioId, source: source ? 'scenario' : 'baseline', replaced: replaced.length },
        tx,
      );
      return {
        dryRun: false,
        replaced,
        overridesAfter,
        scenario: await this.dto(tx, await this.find(tx, id, scenarioId)),
      };
    });
  }
}
