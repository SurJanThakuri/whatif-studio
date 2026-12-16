import { Injectable } from '@nestjs/common';
import { Prisma, type DecisionSpace } from '@prisma/client';
import {
  getTemplateForCategory,
  type ApiFieldError,
  type AssumptionsResponse,
  type AssumptionsWriteResponse,
  type ReadinessDto,
  type TemplateVariable,
  type VariablesResponse,
} from '@whatif/contracts';
import {
  INPUT_LIMITS,
  compareDecimal,
  parseAssumptionValue,
  type CreateVariableInput,
  type PutAssumptionsInput,
  type UpdateVariableInput,
} from '@whatif/validation';
import { DomainException } from '../../common/http-exception.filter';
import { ValidationFailedException } from '../../common/validation-failed.exception';
import { AuditService } from '../../infrastructure/audit/audit.service';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { toAssumptionDto, toVariableDto } from './inputs.mapper';
import { readinessFromData } from './readiness-data';

const notFound = (what: string) => new DomainException(404, 'NOT_FOUND', `${what} not found.`);
const conflict = (what: string) =>
  new DomainException(
    409,
    'VERSION_CONFLICT',
    `${what} was changed elsewhere. Reload to see the latest version.`,
  );

/** Variable rows to create for a new decision, copied from its pinned template version. */
export function variableSeed(
  decisionSpaceId: string,
  variables: readonly TemplateVariable[],
  currencyCode: string | null,
): Prisma.DecisionVariableCreateManyInput[] {
  return variables.map((v, i) => ({
    decisionSpaceId,
    key: v.key,
    label: v.label,
    description: v.help,
    groupName: v.group,
    dataType: v.dataType,
    unit: v.unit,
    currencyCode: v.dataType === 'MONEY' ? currencyCode : null,
    required: v.required,
    perOption: v.perOption,
    minValue: v.min ?? null,
    maxValue: v.max ?? null,
    missingWarning: v.missingWarning ?? null,
    sourceKind: 'TEMPLATE_DEFAULT',
    sortOrder: i,
  }));
}

const slug = (label: string) => {
  const words = label
    .normalize('NFKD')
    .replace(/[^a-zA-Z0-9]+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);
  const camel = words
    .map((w, i) => (i === 0 ? w.toLowerCase() : w[0]!.toUpperCase() + w.slice(1).toLowerCase()))
    .join('');
  return `custom_${camel || 'input'}`.slice(0, 60);
};

@Injectable()
export class InputsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  // ---------- access ----------

  private async owned(userId: string, id: string) {
    const d = await this.prisma.decisionSpace.findFirst({
      where: { id, ownerUserId: userId, deletedAt: null },
    });
    if (!d) throw notFound('Decision');
    return d.templateId ? d : this.pinLegacy(d);
  }

  /**
   * Decisions created before templates existed (M03) have no pinned template. The first time their inputs are
   * touched they are pinned to the current template of their category and given its (empty) inputs. Idempotent
   * and race-safe: the pin only applies while templateId is still null, and variable keys are unique.
   */
  private async pinLegacy(d: DecisionSpace): Promise<DecisionSpace> {
    const template = getTemplateForCategory(d.category);
    await this.prisma.$transaction(async (tx) => {
      const owner = await tx.user.findUniqueOrThrow({
        where: { id: d.ownerUserId },
        select: { preferredCurrency: true },
      });
      await tx.decisionSpace.updateMany({
        where: { id: d.id, templateId: null },
        data: { templateId: template.id, templateVersion: template.version },
      });
      await tx.decisionVariable.createMany({
        data: variableSeed(d.id, template.variables, owner.preferredCurrency),
        skipDuplicates: true,
      });
    });
    return this.prisma.decisionSpace.findUniqueOrThrow({ where: { id: d.id } });
  }

  /** The decision, owned, not deleted, not archived, and pinned to a template (legacy decisions are pinned here). */
  requireEditable(userId: string, id: string) {
    return this.editable(userId, id);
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
    metadata?: Prisma.InputJsonObject,
    tx?: Prisma.TransactionClient,
  ) {
    return this.audit.record(
      { actorUserId: userId, resourceType: 'decision', resourceId: id, action, metadata },
      tx,
    );
  }

  private async touch(tx: Prisma.TransactionClient, id: string) {
    await tx.decisionSpace.update({ where: { id }, data: { updatedAt: new Date() } });
  }

  // ---------- variables ----------

  private activeVariables(decisionSpaceId: string) {
    return this.prisma.decisionVariable.findMany({
      where: { decisionSpaceId, archivedAt: null },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }],
    });
  }

  async listVariables(userId: string, id: string): Promise<VariablesResponse> {
    await this.owned(userId, id);
    return { variables: (await this.activeVariables(id)).map(toVariableDto) };
  }

  async createVariable(userId: string, id: string, input: CreateVariableInput): Promise<VariablesResponse> {
    await this.editable(userId, id);
    this.assertBounds(input.dataType, input.minValue ?? null, input.maxValue ?? null);
    this.assertCurrency(input.dataType, input.currencyCode ?? null);
    await this.prisma.$transaction(async (tx) => {
      const active = await tx.decisionVariable.findMany({
        where: { decisionSpaceId: id, archivedAt: null },
        select: { sortOrder: true },
      });
      if (active.length >= INPUT_LIMITS.maxVariables)
        throw new DomainException(
          409,
          'LIMIT_REACHED',
          `A decision can have at most ${INPUT_LIMITS.maxVariables} inputs.`,
        );
      const base = slug(input.label);
      const taken = new Set(
        (
          await tx.decisionVariable.findMany({
            where: { decisionSpaceId: id, key: { startsWith: base } },
            select: { key: true },
          })
        ).map((k) => k.key),
      );
      let key = base;
      for (let n = 2; taken.has(key); n += 1) key = `${base}_${n}`.slice(0, 64);
      const owner = await tx.decisionSpace.findUniqueOrThrow({
        where: { id },
        select: { owner: { select: { preferredCurrency: true } } },
      });
      await tx.decisionVariable.create({
        data: {
          decisionSpaceId: id,
          key,
          label: input.label,
          description: input.description ?? '',
          groupName: input.group ?? 'Custom',
          dataType: input.dataType,
          unit: input.unit ?? null,
          currencyCode:
            input.dataType === 'MONEY' ? (input.currencyCode ?? owner.owner.preferredCurrency ?? null) : null,
          required: input.required ?? false,
          perOption: input.perOption ?? false,
          minValue: input.minValue ?? null,
          maxValue: input.maxValue ?? null,
          sourceKind: 'USER',
          sortOrder: Math.max(-1, ...active.map((a) => a.sortOrder)) + 1,
        },
      });
      await this.touch(tx, id);
      await this.record(userId, id, 'variable.created', { dataType: input.dataType }, tx);
    });
    return this.listVariables(userId, id);
  }

  async updateVariable(
    userId: string,
    id: string,
    variableId: string,
    input: UpdateVariableInput,
  ): Promise<VariablesResponse> {
    await this.editable(userId, id);
    const current = await this.findVariable(id, variableId);
    const { version, ...f } = input;
    this.assertBounds(
      current.dataType,
      f.minValue !== undefined ? f.minValue : current.minValue,
      f.maxValue !== undefined ? f.maxValue : current.maxValue,
    );
    if (f.currencyCode !== undefined) this.assertCurrency(current.dataType, f.currencyCode);
    await this.prisma.$transaction(async (tx) => {
      const res = await tx.decisionVariable.updateMany({
        where: { id: variableId, decisionSpaceId: id, archivedAt: null, version },
        data: {
          ...(f.label !== undefined ? { label: f.label } : {}),
          ...(f.description !== undefined ? { description: f.description } : {}),
          ...(f.group !== undefined ? { groupName: f.group } : {}),
          ...(f.unit !== undefined ? { unit: f.unit } : {}),
          ...(f.currencyCode !== undefined ? { currencyCode: f.currencyCode } : {}),
          ...(f.required !== undefined ? { required: f.required } : {}),
          ...(f.minValue !== undefined ? { minValue: f.minValue } : {}),
          ...(f.maxValue !== undefined ? { maxValue: f.maxValue } : {}),
          version: { increment: 1 },
          updatedAt: new Date(),
        },
      });
      if (res.count !== 1) throw conflict('This input');
      await this.touch(tx, id);
      await this.record(userId, id, 'variable.updated', { fields: Object.keys(f) }, tx);
    });
    return this.listVariables(userId, id);
  }

  /** Removing an input archives it so past references stay intact; its key stays reserved. */
  async archiveVariable(userId: string, id: string, variableId: string): Promise<VariablesResponse> {
    await this.editable(userId, id);
    await this.findVariable(id, variableId);
    await this.prisma.$transaction(async (tx) => {
      await tx.decisionVariable.update({
        where: { id: variableId },
        data: { archivedAt: new Date(), version: { increment: 1 } },
      });
      await this.touch(tx, id);
      await this.record(userId, id, 'variable.archived', undefined, tx);
    });
    return this.listVariables(userId, id);
  }

  /** One currency for all money inputs of a decision, so unlike currencies are never silently mixed. */
  async setCurrency(userId: string, id: string, currencyCode: string): Promise<VariablesResponse> {
    await this.editable(userId, id);
    await this.prisma.$transaction(async (tx) => {
      await tx.decisionVariable.updateMany({
        where: { decisionSpaceId: id, dataType: 'MONEY' },
        data: { currencyCode, version: { increment: 1 }, updatedAt: new Date() },
      });
      await this.touch(tx, id);
      await this.record(userId, id, 'variable.currency_set', { currencyCode }, tx);
    });
    return this.listVariables(userId, id);
  }

  private async findVariable(decisionSpaceId: string, id: string) {
    const v = await this.prisma.decisionVariable.findFirst({
      where: { id, decisionSpaceId, archivedAt: null },
    });
    if (!v) throw notFound('Input');
    return v;
  }

  private assertBounds(dataType: string, min: string | null, max: string | null) {
    const errors: ApiFieldError[] = [];
    if ((min !== null || max !== null) && !['MONEY', 'DECIMAL', 'INTEGER', 'PERCENT'].includes(dataType))
      errors.push({ path: 'minValue', code: 'INVALID', message: 'Limits only apply to numeric inputs.' });
    else if (min !== null && max !== null && (compareDecimal(min, max) ?? 0) > 0)
      errors.push({ path: 'minValue', code: 'INVALID', message: 'The minimum can’t be above the maximum.' });
    if (errors.length) throw new ValidationFailedException(errors);
  }

  private assertCurrency(dataType: string, currency: string | null) {
    if (currency !== null && dataType !== 'MONEY')
      throw new ValidationFailedException([
        { path: 'currencyCode', code: 'INVALID', message: 'Only money inputs have a currency.' },
      ]);
  }

  // ---------- assumptions ----------

  /**
   * Baseline rows, plus — when a scenario is given — that scenario's overrides. Clients and the engine resolve
   * the two layers with resolveAssumptions(); rows of other scenarios are never returned.
   */
  private async rowsFor(decisionSpaceId: string, scenarioId: string | null) {
    return this.prisma.decisionAssumption.findMany({
      where: {
        decisionSpaceId,
        AND: [
          { OR: scenarioId === null ? [{ scenarioId: null }] : [{ scenarioId: null }, { scenarioId }] },
          { OR: [{ optionId: null }, { option: { archivedAt: null } }] },
        ],
        variable: { archivedAt: null },
      },
      orderBy: { createdAt: 'asc' },
    });
  }

  /** A scenario of this (already authorised) decision; 404 for anything else. */
  async scenarioOf(decisionSpaceId: string, scenarioId: string) {
    const s = await this.prisma.scenario.findFirst({ where: { id: scenarioId, decisionSpaceId } });
    if (!s) throw notFound('Scenario');
    return s;
  }

  private async editableScenario(decisionSpaceId: string, scenarioId: string | null) {
    if (scenarioId === null) return;
    const s = await this.scenarioOf(decisionSpaceId, scenarioId);
    if (s.status === 'ARCHIVED')
      throw new DomainException(
        409,
        'SCENARIO_ARCHIVED',
        'This scenario is archived. Restore it to make changes.',
      );
  }

  async listAssumptions(
    userId: string,
    id: string,
    scenarioId: string | null = null,
  ): Promise<AssumptionsResponse> {
    await this.owned(userId, id);
    if (scenarioId !== null) await this.scenarioOf(id, scenarioId);
    return { assumptions: (await this.rowsFor(id, scenarioId)).map(toAssumptionDto) };
  }

  async putAssumptions(
    userId: string,
    id: string,
    input: PutAssumptionsInput,
    scenarioId: string | null = null,
  ): Promise<AssumptionsWriteResponse> {
    await this.editable(userId, id);
    await this.editableScenario(id, scenarioId);
    const [variables, options] = await Promise.all([
      this.activeVariables(id),
      this.prisma.decisionOption.findMany({
        where: { decisionSpaceId: id, archivedAt: null },
        select: { id: true },
      }),
    ]);
    const varById = new Map(variables.map((v) => [v.id, v]));
    const optionIds = new Set(options.map((o) => o.id));

    // Validate everything first so one bad value rejects the whole request (nothing half-saved).
    const errors: ApiFieldError[] = [];
    const normalised: Array<{
      item: PutAssumptionsInput['assumptions'][number];
      value: string | number | boolean | null;
    }> = [];
    input.assumptions.forEach((item, i) => {
      const at = (f: string) => `assumptions.${i}.${f}`;
      const v = varById.get(item.variableId);
      if (!v)
        return void errors.push({
          path: at('variableId'),
          code: 'NOT_FOUND',
          message: 'That input doesn’t exist on this decision.',
        });
      const optionId = item.optionId ?? null;
      if (v.perOption && optionId === null)
        return void errors.push({
          path: at('optionId'),
          code: 'REQUIRED',
          message: 'Choose which option this value is for.',
        });
      if (!v.perOption && optionId !== null)
        return void errors.push({
          path: at('optionId'),
          code: 'INVALID',
          message: 'This input applies to the whole decision, not to one option.',
        });
      if (optionId !== null && !optionIds.has(optionId))
        return void errors.push({
          path: at('optionId'),
          code: 'NOT_FOUND',
          message: 'That option doesn’t exist on this decision.',
        });
      if (item.status === 'UNKNOWN') return void normalised.push({ item, value: null });
      const parsed = parseAssumptionValue(v, item.value);
      if (!parsed.ok)
        return void errors.push({ path: at('value'), code: 'INVALID_VALUE', message: parsed.message });
      normalised.push({ item, value: parsed.value });
    });
    if (errors.length) throw new ValidationFailedException(errors);

    await this.prisma.$transaction(async (tx) => {
      for (const { item, value } of normalised) {
        const optionId = item.optionId ?? null;
        const existing = await tx.decisionAssumption.findFirst({
          where: { decisionSpaceId: id, variableId: item.variableId, optionId, scenarioId },
        });
        const data = {
          status: item.status,
          valueJson: value === null ? Prisma.DbNull : (value as Prisma.InputJsonValue),
          sourceDescription: item.sourceDescription ?? null,
          notes: item.notes ?? null,
        };
        if (!existing) {
          if (item.expectedVersion !== null) throw conflict('This input');
          try {
            await tx.decisionAssumption.create({
              data: { decisionSpaceId: id, variableId: item.variableId, optionId, scenarioId, ...data },
            });
          } catch (e) {
            if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002')
              throw conflict('This input');
            // the scenario was deleted while this request was running
            if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2003')
              throw notFound('Scenario');
            throw e;
          }
        } else {
          if (item.expectedVersion !== existing.version) throw conflict('This input');
          const res = await tx.decisionAssumption.updateMany({
            where: { id: existing.id, version: existing.version },
            data: { ...data, version: { increment: 1 }, updatedAt: new Date() },
          });
          if (res.count !== 1) throw conflict('This input');
        }
      }
      await this.touch(tx, id);
      // Counts only: values can be sensitive financial data and never go into the audit trail.
      await this.record(
        userId,
        id,
        'assumptions.updated',
        { count: normalised.length, scenario: scenarioId !== null },
        tx,
      );
    });
    return {
      assumptions: (await this.rowsFor(id, scenarioId)).map(toAssumptionDto),
      readiness: await this.computeFor(id, scenarioId),
    };
  }

  async deleteAssumption(
    userId: string,
    id: string,
    assumptionId: string,
    version: number,
    scenarioId: string | null = null,
  ): Promise<AssumptionsWriteResponse> {
    await this.editable(userId, id);
    await this.editableScenario(id, scenarioId);
    await this.prisma.$transaction(async (tx) => {
      const res = await tx.decisionAssumption.deleteMany({
        where: { id: assumptionId, decisionSpaceId: id, scenarioId, version },
      });
      if (res.count !== 1) {
        const exists = await tx.decisionAssumption.findFirst({
          where: { id: assumptionId, decisionSpaceId: id, scenarioId },
        });
        throw exists ? conflict('This input') : notFound('Input value');
      }
      await this.touch(tx, id);
      await this.record(userId, id, 'assumptions.cleared', undefined, tx);
    });
    return {
      assumptions: (await this.rowsFor(id, scenarioId)).map(toAssumptionDto),
      readiness: await this.computeFor(id, scenarioId),
    };
  }

  // ---------- readiness ----------

  async readiness(userId: string, id: string, scenarioId: string | null = null): Promise<ReadinessDto> {
    await this.owned(userId, id);
    if (scenarioId !== null) await this.scenarioOf(id, scenarioId);
    return this.computeFor(id, scenarioId);
  }

  private async computeFor(id: string, scenarioId: string | null = null): Promise<ReadinessDto> {
    const d = await this.prisma.decisionSpace.findUniqueOrThrow({
      where: { id },
      select: {
        category: true,
        templateId: true,
        templateVersion: true,
        options: {
          where: { archivedAt: null },
          orderBy: { sortOrder: 'asc' },
          select: { id: true, name: true },
        },
        _count: { select: { factors: true } },
      },
    });
    const [variables, rows] = await Promise.all([this.activeVariables(id), this.rowsFor(id, scenarioId)]);
    return readinessFromData({ ...d, factorCount: d._count.factors }, variables, rows, scenarioId);
  }
}
