import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { Prisma, type ScenarioSnapshot } from '@prisma/client';
import {
  getTemplateVersion,
  type PlaygroundDto,
  type PlaygroundParameterDto,
  type ResultsStateDto,
  type SensitivityOptionsDto,
  type SensitivityResponseDto,
  type SimulationRunDto,
  type StaleReason,
  type SnapshotDto,
  type SnapshotListDto,
  type SnapshotSummaryDto,
} from '@whatif/contracts';
import {
  InvalidInputError,
  SensitivityRequestError,
  rankSensitivity,
  runModel,
  runSweep,
  sensitivityOptions,
} from '@whatif/decision-engine';
import type { PlaygroundInput, SensitivityInput } from '@whatif/validation';
import type { ApiFieldError } from '@whatif/contracts';
import { DomainException } from '../../common/http-exception.filter';
import { ValidationFailedException } from '../../common/validation-failed.exception';
import { AuditService } from '../../infrastructure/audit/audit.service';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { EntitlementsService } from '../entitlements/entitlements.service';
import { InputsService } from '../inputs/inputs.service';
import { readinessFromData, toAssumptionRows } from '../inputs/readiness-data';
import { resolveAssumptions } from '../inputs/resolve';
import { buildModelRequests, InputAssemblyError, variableKeyFor } from './model-inputs';

const MAX_LIST = 100;

type Json = Prisma.InputJsonValue;
const asJson = (v: unknown): Json => v as Json;

export const toSummary = (s: ScenarioSnapshot): SnapshotSummaryDto => {
  const ctx = (s.contextJson ?? {}) as { optionName?: string | null; scenarioName?: string | null };
  return {
    id: s.id,
    runId: s.runId,
    scenarioId: s.scenarioId,
    scenarioName: ctx.scenarioName ?? null,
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
  provenance: ((s.contextJson ?? {}) as { provenance?: SnapshotDto['provenance'] }).provenance ?? [],
});

@Injectable()
export class SimulationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly inputs: InputsService,
    private readonly entitlements: EntitlementsService,
  ) {}

  private async owned(userId: string, id: string) {
    const d = await this.prisma.decisionSpace.findFirst({
      where: { id, ownerUserId: userId, deletedAt: null },
    });
    if (!d) throw new DomainException(404, 'NOT_FOUND', 'Decision not found.');
    return d;
  }

  /** One consistent read of everything a calculation depends on (call inside a repeatable-read transaction). */
  private async load(tx: Prisma.TransactionClient, id: string, scenarioId: string | null) {
    const scenario =
      scenarioId === null
        ? null
        : await tx.scenario.findFirst({ where: { id: scenarioId, decisionSpaceId: id } });
    if (scenarioId !== null && !scenario) throw new DomainException(404, 'NOT_FOUND', 'Scenario not found.');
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
          AND: [
            { OR: scenarioId === null ? [{ scenarioId: null }] : [{ scenarioId: null }, { scenarioId }] },
            { OR: [{ optionId: null }, { option: { archivedAt: null } }] },
          ],
          variable: { archivedAt: null },
        },
      }),
    ]);
    return { d, variables, rows, scenario };
  }

  /** Readiness check and model-request assembly shared by calculating and by the staleness check. */
  private assemble(ctx: Awaited<ReturnType<SimulationsService['load']>>, scenarioId: string | null) {
    const { d, variables, rows } = ctx;
    const readiness = readinessFromData({ ...d, factorCount: d._count.factors }, variables, rows, scenarioId);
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
    try {
      return buildModelRequests({
        bindings: template.modelBindings,
        variables,
        options: d.options,
        resolved: resolveAssumptions(toAssumptionRows(rows), scenarioId),
      });
    } catch (e) {
      if (e instanceof InputAssemblyError) throw new DomainException(409, e.code, e.message);
      throw e;
    }
  }

  /**
   * Runs the models bound to the decision's pinned template for the baseline (scenarioId null) or one scenario and
   * stores one immutable snapshot per result. Inputs are read and the snapshots written inside ONE repeatable-read
   * transaction, so a concurrent edit can never produce a calculation that mixes old and new values. The run is
   * all-or-nothing: a failed recalculation stores nothing, so the previous successful result stays as it was.
   */
  async simulate(userId: string, id: string, scenarioId: string | null = null): Promise<SimulationRunDto> {
    await this.inputs.requireEditable(userId, id); // owner, not archived, legacy decisions pinned
    const runId = randomUUID();
    const calculatedAt = new Date();

    const snapshots = await this.prisma.$transaction(
      async (tx) => {
        const ctx = await this.load(tx, id, scenarioId);
        const { d, scenario } = ctx;
        if (scenario?.status === 'ARCHIVED')
          throw new DomainException(
            409,
            'SCENARIO_ARCHIVED',
            'This scenario is archived. Restore it to calculate.',
          );
        const requests = this.assemble(ctx, scenarioId);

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
                  scenarioId,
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
                  contextJson: asJson({
                    optionName: req.option?.name ?? null,
                    scenarioName: scenario?.name ?? null,
                    provenance: req.provenance,
                  }),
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
              scenario: scenarioId !== null,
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

  /**
   * The latest successful calculation (kept even when out of date) and whether it still matches the current
   * inputs. "Matches" means: the same options produce the same input hashes under the same model versions.
   */
  async results(userId: string, id: string, scenarioId: string | null = null): Promise<ResultsStateDto> {
    await this.owned(userId, id);
    return this.prisma.$transaction(
      async (tx) => {
        const scenario =
          scenarioId === null
            ? null
            : await tx.scenario.findFirst({ where: { id: scenarioId, decisionSpaceId: id } });
        if (scenarioId !== null && !scenario)
          throw new DomainException(404, 'NOT_FOUND', 'Scenario not found.');
        const head = await tx.scenarioSnapshot.findFirst({
          where: { decisionSpaceId: id, scenarioId, status: 'SUCCEEDED' },
          orderBy: [{ calculatedAt: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
        });
        const base = { scenarioId, scenarioName: scenario?.name ?? null };
        if (!head) return { ...base, latest: null, stale: false, staleReason: null };
        const rows = await tx.scenarioSnapshot.findMany({
          where: { decisionSpaceId: id, scenarioId, runId: head.runId },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        });
        const latest = {
          runId: head.runId,
          calculatedAt: head.calculatedAt.toISOString(),
          snapshots: rows.map(toSnapshotDto),
        };

        let staleReason: StaleReason | null = null;
        try {
          const ctx = await this.load(tx, id, scenarioId);
          const requests = this.assemble(ctx, scenarioId);
          const now = new Map<string, { hash: string; model: string }>();
          for (const req of requests) {
            const env = runModel({
              modelId: req.modelId,
              modelVersion: req.modelVersion,
              input: req.input,
              calculatedAt: head.calculatedAt.toISOString(),
            });
            now.set(req.option?.id ?? '', {
              hash: env.inputHash,
              model: `${env.metadata.modelId}@${env.metadata.modelVersion}/${env.metadata.engineVersion}`,
            });
          }
          const then = new Map(
            rows.map((r) => [
              r.optionId ?? '',
              { hash: r.inputHash, model: `${r.modelId}@${r.modelVersion}/${r.engineVersion}` },
            ]),
          );
          const sameKeys = now.size === then.size && [...now.keys()].every((k) => then.has(k));
          if (sameKeys && [...now].some(([k, v]) => then.get(k)!.model !== v.model))
            staleReason = 'MODEL_CHANGED';
          else if (!sameKeys || [...now].some(([k, v]) => then.get(k)!.hash !== v.hash))
            staleReason = 'INPUTS_CHANGED';
        } catch (e) {
          if (e instanceof DomainException || e instanceof InvalidInputError)
            staleReason = 'INPUTS_INCOMPLETE';
          else throw e;
        }
        return { ...base, latest, stale: staleReason !== null, staleReason };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  /** Requests for a scenario (or the baseline), read in one consistent transaction, after the readiness check. */
  private async requestsFor(userId: string, id: string, scenarioId: string | null) {
    await this.owned(userId, id);
    return this.prisma.$transaction(
      async (tx) => {
        const ctx = await this.load(tx, id, scenarioId);
        return this.assemble(ctx, scenarioId);
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead },
    );
  }

  /** Which inputs can be varied and which result metrics can be tracked, per option. */
  async sensitivityOptions(
    userId: string,
    id: string,
    scenarioId: string | null,
  ): Promise<SensitivityOptionsDto> {
    await this.owned(userId, id);
    await this.entitlements.requireFeature(userId, 'sensitivity', id);
    const requests = await this.requestsFor(userId, id, scenarioId);
    return {
      scenarioId,
      currency: (requests[0]?.input.currency as string | undefined) ?? null,
      targets: requests.map((req) => {
        const o = sensitivityOptions(req.modelId, req.modelVersion, req.input);
        return {
          optionId: req.option?.id ?? null,
          optionName: req.option?.name ?? null,
          parameters: o.parameters,
          metrics: o.metrics,
        };
      }),
    };
  }

  /** Reproducible, read-only analysis: nothing is stored and no snapshot is created. */
  async sensitivity(userId: string, id: string, body: SensitivityInput): Promise<SensitivityResponseDto> {
    await this.owned(userId, id);
    await this.entitlements.requireFeature(userId, 'sensitivity', id);
    const scenarioId = body.scenarioId ?? null;
    const requests = await this.requestsFor(userId, id, scenarioId);
    const optionId = body.optionId ?? null;
    const req =
      requests.length === 1 && requests[0]!.option === null
        ? requests[0]
        : requests.find((r) => r.option?.id === optionId);
    if (!req)
      throw new ValidationFailedException([
        { path: 'optionId', code: 'REQUIRED', message: 'Choose which option to analyse.' },
      ]);
    const base = {
      scenarioId,
      optionId: req.option?.id ?? null,
      optionName: req.option?.name ?? null,
      currency: (req.input.currency as string | undefined) ?? null,
      note: 'Shows how this result responds when one assumption changes and everything else stays the same. It is not a forecast and says nothing about how likely any value is.',
    };
    try {
      if (body.mode === 'rank')
        return {
          ...base,
          mode: 'rank',
          rank: rankSensitivity({
            modelId: req.modelId,
            modelVersion: req.modelVersion,
            input: req.input,
            metricKey: body.metric,
            changePercent: body.changePercent,
          }),
        };
      return {
        ...base,
        mode: 'sweep',
        sweep: runSweep({
          modelId: req.modelId,
          modelVersion: req.modelVersion,
          input: req.input,
          field: body.field,
          low: body.low,
          high: body.high,
          steps: body.steps,
          metricKey: body.metric,
        }),
      };
    } catch (e) {
      if (e instanceof SensitivityRequestError) {
        const path = {
          UNKNOWN_PARAMETER: 'field',
          NOT_PROVIDED: 'field',
          BAD_RANGE: 'low',
          UNKNOWN_METRIC: 'metric',
        }[e.code];
        throw new ValidationFailedException([{ path, code: e.code, message: e.message }]);
      }
      throw e;
    }
  }

  /**
   * What-if sandbox: applies the given values to a copy of the decision's inputs and recalculates every option
   * with the real engine. Nothing is stored and no snapshot is created, so it can never alter a saved result.
   * Only the inputs sensitivity analysis may vary (amounts and rates) can be changed.
   */
  async playground(userId: string, id: string, body: PlaygroundInput): Promise<PlaygroundDto> {
    await this.owned(userId, id);
    const scenarioId = body.scenarioId ?? null;
    const requests = await this.requestsFor(userId, id, scenarioId);
    const perRequest = requests.map((req) => ({
      req,
      params: sensitivityOptions(req.modelId, req.modelVersion, req.input).parameters,
    }));
    const parameters: PlaygroundParameterDto[] = perRequest.flatMap(({ req, params }) =>
      params.map((p) => ({
        field: p.field,
        label: p.label,
        kind: p.kind,
        variableKey: variableKeyFor(req.modelId, p.field),
        optionId: req.option?.id ?? null,
        optionName: req.option?.name ?? null,
        baseValue: p.baseValue,
      })),
    );
    const unknown: ApiFieldError[] = [];
    body.changes.forEach((c, i) => {
      const ok = parameters.some(
        (p) => p.field === c.field && (c.optionId == null || p.optionId === c.optionId),
      );
      if (!ok)
        unknown.push({
          path: `changes.${i}.field`,
          code: 'UNKNOWN_PARAMETER',
          message: 'That value can’t be explored for this decision.',
        });
    });
    if (unknown.length > 0) throw new ValidationFailedException(unknown);

    const calculatedAt = new Date().toISOString();
    const options = perRequest.map(({ req, params }) => {
      const input: Record<string, unknown> = { ...req.input };
      for (const c of body.changes) {
        const applies = c.optionId == null || c.optionId === req.option?.id;
        if (applies && params.some((p) => p.field === c.field)) input[c.field] = c.value;
      }
      const base = {
        optionId: req.option?.id ?? null,
        optionName: req.option?.name ?? null,
        modelId: req.modelId,
        currency: (req.input.currency as string | undefined) ?? null,
      };
      try {
        const out = runModel({
          modelId: req.modelId,
          modelVersion: req.modelVersion,
          input,
          calculatedAt,
        });
        return { ...base, result: out.result, warnings: [...req.warnings, ...out.warnings], problem: null };
      } catch (e) {
        if (e instanceof InvalidInputError)
          return {
            ...base,
            result: null,
            warnings: [],
            problem: e.issues.map((i) => i.message).join(' '),
          };
        throw e;
      }
    });
    return {
      scenarioId,
      currency: (requests[0]?.input.currency as string | undefined) ?? null,
      parameters,
      options,
      note: 'A throwaway what-if: nothing here is saved, and it is not a forecast. Save it as a scenario to keep it.',
    };
  }

  async list(
    userId: string,
    id: string,
    limit: number,
    runId?: string,
    scenarioId?: string,
  ): Promise<SnapshotListDto> {
    await this.owned(userId, id);
    const rows = await this.prisma.scenarioSnapshot.findMany({
      where: {
        decisionSpaceId: id,
        ...(runId ? { runId } : {}),
        ...(scenarioId ? { scenarioId } : {}),
      },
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
