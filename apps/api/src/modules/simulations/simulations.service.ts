import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { Prisma, type ScenarioSnapshot } from '@prisma/client';
import {
  getTemplateVersion,
  type SimulationRunDto,
  type SnapshotDto,
  type SnapshotListDto,
  type SnapshotSummaryDto,
} from '@whatif/contracts';
import { InvalidInputError, runModel } from '@whatif/decision-engine';
import type { ApiFieldError } from '@whatif/contracts';
import { DomainException } from '../../common/http-exception.filter';
import { ValidationFailedException } from '../../common/validation-failed.exception';
import { AuditService } from '../../infrastructure/audit/audit.service';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { InputsService } from '../inputs/inputs.service';
import { readinessFromData, toAssumptionRows } from '../inputs/readiness-data';
import { resolveAssumptions } from '../inputs/resolve';
import { buildModelRequests, InputAssemblyError } from './model-inputs';

const MAX_LIST = 100;

type Json = Prisma.InputJsonValue;
const asJson = (v: unknown): Json => v as Json;

export const toSummary = (s: ScenarioSnapshot): SnapshotSummaryDto => {
  const ctx = (s.contextJson ?? {}) as { optionName?: string | null };
  return {
    id: s.id,
    runId: s.runId,
    optionId: s.optionId,
    optionName: ctx.optionName ?? null,
    modelId: s.modelId,
    modelVersion: s.modelVersion,
    engineVersion: s.engineVersion,
    templateId: s.templateId,
    templateVersion: s.templateVersion,
    currency: s.currency,
    inputHash: s.inputHash,
    status: s.status,
    warningCount: Array.isArray(s.warningsJson) ? s.warningsJson.length : 0,
    calculatedAt: s.calculatedAt.toISOString(),
  };
};

export const toSnapshotDto = (s: ScenarioSnapshot): SnapshotDto => ({
  ...toSummary(s),
  input: s.inputPayload,
  result: s.resultJson,
  warnings: s.warningsJson as unknown as SnapshotDto['warnings'],
  explanation: s.explanationJson as unknown as SnapshotDto['explanation'],
  units: s.unitsJson as unknown as Record<string, string>,
});

@Injectable()
export class SimulationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly inputs: InputsService,
  ) {}

  private async owned(userId: string, id: string) {
    const d = await this.prisma.decisionSpace.findFirst({
      where: { id, ownerUserId: userId, deletedAt: null },
    });
    if (!d) throw new DomainException(404, 'NOT_FOUND', 'Decision not found.');
    return d;
  }

  /**
   * Runs the models bound to the decision's pinned template and stores one immutable snapshot per result.
   * Inputs are read and the snapshots written inside ONE repeatable-read transaction, so a concurrent edit can
   * never produce a calculation that mixes old and new values. The run is all-or-nothing.
   */
  async simulate(userId: string, id: string): Promise<SimulationRunDto> {
    await this.inputs.requireEditable(userId, id); // owner, not archived, legacy decisions pinned
    const runId = randomUUID();
    const calculatedAt = new Date();

    const snapshots = await this.prisma.$transaction(
      async (tx) => {
        const d = await tx.decisionSpace.findUniqueOrThrow({
          where: { id },
          include: {
            options: {
              where: { archivedAt: null },
              orderBy: { sortOrder: 'asc' },
              select: { id: true, name: true },
            },
            _count: { select: { factors: true } },
          },
        });
        const [variables, rows] = await Promise.all([
          tx.decisionVariable.findMany({
            where: { decisionSpaceId: id, archivedAt: null },
            orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
          }),
          tx.decisionAssumption.findMany({
            where: {
              decisionSpaceId: id,
              scenarioId: null,
              variable: { archivedAt: null },
              OR: [{ optionId: null }, { option: { archivedAt: null } }],
            },
          }),
        ]);

        const readiness = readinessFromData({ ...d, factorCount: d._count.factors }, variables, rows);
        if (!readiness.ready) {
          const blockers = readiness.missing.length + readiness.unknown.filter((u) => u.required).length;
          throw new DomainException(
            409,
            'NOT_READY',
            blockers > 0
              ? `${blockers} required input${blockers === 1 ? ' is' : 's are'} missing or unknown. Complete them before calculating.`
              : (readiness.issues.find((i) => i.severity === 'error')?.message ??
                  'This decision is not ready to calculate.'),
          );
        }

        const template =
          d.templateId && d.templateVersion ? getTemplateVersion(d.templateId, d.templateVersion) : undefined;
        if (!template || template.modelBindings.length === 0)
          throw new DomainException(409, 'NO_MODEL', 'This kind of decision has no calculation model yet.');

        let requests;
        try {
          requests = buildModelRequests({
            bindings: template.modelBindings,
            variables,
            options: d.options,
            resolved: resolveAssumptions(toAssumptionRows(rows)),
          });
        } catch (e) {
          if (e instanceof InputAssemblyError) throw new DomainException(409, e.code, e.message);
          throw e;
        }

        const created: ScenarioSnapshot[] = [];
        const problems: ApiFieldError[] = [];
        for (const req of requests) {
          try {
            const env = runModel({
              modelId: req.modelId,
              modelVersion: req.modelVersion,
              input: req.input,
              calculatedAt: calculatedAt.toISOString(),
            });
            created.push(
              await tx.scenarioSnapshot.create({
                data: {
                  decisionSpaceId: id,
                  scenarioId: null,
                  optionId: req.option?.id ?? null,
                  runId,
                  modelId: env.metadata.modelId,
                  modelVersion: env.metadata.modelVersion,
                  engineVersion: env.metadata.engineVersion,
                  templateId: d.templateId,
                  templateVersion: d.templateVersion,
                  currency: env.metadata.currency ?? null,
                  inputPayload: asJson(env.input),
                  inputHash: env.inputHash,
                  resultJson: asJson(env.result),
                  warningsJson: asJson([...req.warnings, ...env.warnings]),
                  explanationJson: asJson(env.explanation),
                  unitsJson: asJson(env.metadata.units),
                  contextJson: asJson({ optionName: req.option?.name ?? null }),
                  status: 'SUCCEEDED',
                  calculatedAt,
                },
              }),
            );
          } catch (e) {
            if (!(e instanceof InvalidInputError)) throw e;
            for (const issue of e.issues)
              problems.push({
                path: req.option ? `${req.option.name}: ${issue.path}` : issue.path,
                code: 'CALCULATION_INPUT_INVALID',
                message: issue.message,
              });
          }
        }
        if (problems.length) throw new ValidationFailedException(problems);

        await this.audit.record(
          {
            actorUserId: userId,
            resourceType: 'decision',
            resourceId: id,
            action: 'simulation.run',
            // counts and identifiers only; never input values or results
            metadata: {
              runId,
              snapshots: created.length,
              models: [...new Set(created.map((c) => c.modelId))],
            },
          },
          tx,
        );
        return created;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );

    return { runId, snapshots: snapshots.map(toSnapshotDto) };
  }

  async list(userId: string, id: string, limit: number, runId?: string): Promise<SnapshotListDto> {
    await this.owned(userId, id);
    const rows = await this.prisma.scenarioSnapshot.findMany({
      where: { decisionSpaceId: id, ...(runId ? { runId } : {}) },
      orderBy: [{ calculatedAt: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
      take: Math.min(limit, MAX_LIST),
    });
    return { snapshots: rows.map(toSummary) };
  }

  async get(userId: string, id: string, snapshotId: string): Promise<SnapshotDto> {
    await this.owned(userId, id);
    const s = await this.prisma.scenarioSnapshot.findFirst({
      where: { id: snapshotId, decisionSpaceId: id },
    });
    if (!s) throw new DomainException(404, 'NOT_FOUND', 'Calculation not found.');
    return toSnapshotDto(s);
  }
}
