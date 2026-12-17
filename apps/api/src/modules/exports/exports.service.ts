import { createHash, randomUUID } from 'node:crypto';
import { Inject, Injectable, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import type { ExportDto, ExportKind, SnapshotDto } from '@whatif/contracts';
import { ENGINE_VERSION, metricsFor, readMetric } from '@whatif/decision-engine';
import { DomainException } from '../../common/http-exception.filter';
import { APP_ENV, type AppEnv } from '../../config/env';
import { AuditService } from '../../infrastructure/audit/audit.service';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { EntitlementsService } from '../entitlements/entitlements.service';
import { toSnapshotDto } from '../simulations/simulations.service';
import { toCsv } from './csv';
import { buildPdf, type PdfLine } from './pdf';

const HOUR_MS = 3_600_000;
const MAX_SNAPSHOTS = 500;
const notFound = () => new DomainException(404, 'NOT_FOUND', 'Not found.');

const scalar = (v: unknown): string =>
  v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v);

/** Every leaf of a result as path → value (complete, unlike the sampled AI facts). */
function leaves(node: unknown, path = '', out: Array<[string, string]> = []): Array<[string, string]> {
  if (Array.isArray(node)) node.forEach((v, i) => leaves(v, `${path}[${i}]`, out));
  else if (node && typeof node === 'object') {
    for (const [k, v] of Object.entries(node)) leaves(v, path ? `${path}.${k}` : k, out);
  } else if (node !== null && node !== undefined) out.push([path, String(node)]);
  return out;
}

const FILE: Record<ExportKind, { ext: string; type: string; label: string }> = {
  ASSUMPTIONS_CSV: { ext: 'csv', type: 'text/csv; charset=utf-8', label: 'assumptions' },
  SNAPSHOTS_CSV: { ext: 'csv', type: 'text/csv; charset=utf-8', label: 'calculations' },
  COMPARISON_CSV: { ext: 'csv', type: 'text/csv; charset=utf-8', label: 'comparison' },
  SUMMARY_PDF: { ext: 'pdf', type: 'application/pdf', label: 'summary' },
};

const slug = (s: string) =>
  s
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .toLowerCase()
    .slice(0, 40) || 'decision';

@Injectable()
export class ExportsService implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly entitlements: EntitlementsService,
    @Inject(APP_ENV) private readonly env: AppEnv,
  ) {}

  private dto(f: {
    id: string;
    decisionId: string;
    kind: string;
    filename: string;
    contentType: string;
    content: Uint8Array;
    createdAt: Date;
    expiresAt: Date;
  }): ExportDto {
    return {
      id: f.id,
      decisionId: f.decisionId,
      kind: f.kind as ExportKind,
      filename: f.filename,
      contentType: f.contentType,
      sizeBytes: f.content.byteLength,
      createdAt: f.createdAt.toISOString(),
      expiresAt: f.expiresAt.toISOString(),
      downloadPath: `/api/v1/exports/${f.id}`,
    };
  }

  async create(userId: string, decisionId: string, kind: ExportKind): Promise<ExportDto> {
    const decision = await this.prisma.decisionSpace.findFirst({
      where: { id: decisionId, ownerUserId: userId, deletedAt: null },
    });
    if (!decision) throw notFound();
    await this.entitlements.requireFeature(userId, 'export', decisionId);
    const recent = await this.prisma.exportFile.count({
      where: { userId, createdAt: { gt: new Date(Date.now() - HOUR_MS) } },
    });
    if (recent >= this.env.EXPORTS_PER_HOUR) {
      throw new DomainException(429, 'RATE_LIMITED', 'Too many exports. Try again in a little while.');
    }

    const generatedAt = new Date();
    const content = await this.generate(userId, decision.id, kind, generatedAt);
    const meta = FILE[kind];
    const row = await this.prisma.exportFile.create({
      data: {
        id: randomUUID(),
        userId,
        decisionId,
        kind,
        filename: `whatif-${slug(decision.title)}-${meta.label}-${generatedAt.toISOString().slice(0, 10)}.${meta.ext}`,
        contentType: meta.type,
        content: new Uint8Array(content),
        sha256: createHash('sha256').update(content).digest('hex'),
        expiresAt: new Date(generatedAt.getTime() + this.env.EXPORT_TTL_HOURS * HOUR_MS),
      },
    });
    await this.audit.record({
      actorUserId: userId,
      resourceType: 'decision',
      resourceId: decisionId,
      action: 'export.created',
      metadata: { kind },
    });
    return this.dto(row);
  }

  /** Owner-only; an expired file is removed and reported as not found. */
  async download(userId: string, exportId: string) {
    const f = await this.prisma.exportFile.findFirst({ where: { id: exportId, userId } });
    if (!f) throw notFound();
    if (f.expiresAt <= new Date()) {
      await this.prisma.exportFile.deleteMany({ where: { id: f.id } });
      throw new DomainException(404, 'EXPORT_EXPIRED', 'This export has expired. Create a new one.');
    }
    return {
      filename: f.filename,
      contentType: f.contentType,
      content: Buffer.from(f.content),
      sha256: f.sha256,
    };
  }

  purgeExpired(now = new Date()) {
    return this.prisma.exportFile.deleteMany({ where: { expiresAt: { lte: now } } });
  }

  // ---------- content ----------

  private header(d: { title: string }, generatedAt: Date): string[] {
    return [
      `WhatIf Studio export - ${d.title}`,
      `Generated ${generatedAt.toISOString()} | engine ${ENGINE_VERSION}`,
      'Projections from your own assumptions, not predictions.',
    ];
  }

  private async snapshots(decisionId: string, take = MAX_SNAPSHOTS): Promise<SnapshotDto[]> {
    const rows = await this.prisma.scenarioSnapshot.findMany({
      where: { decisionSpaceId: decisionId },
      orderBy: { calculatedAt: 'desc' },
      take,
    });
    return rows.map(toSnapshotDto);
  }

  /** Newest successful calculation per scenario and option. */
  private latest(all: SnapshotDto[]): SnapshotDto[] {
    const seen = new Set<string>();
    return all.filter((s) => {
      const key = `${s.scenarioId ?? ''}|${s.optionId ?? ''}`;
      if (s.status !== 'SUCCEEDED' || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  private async generate(userId: string, decisionId: string, kind: ExportKind, at: Date): Promise<Buffer> {
    const d = await this.prisma.decisionSpace.findFirstOrThrow({
      where: { id: decisionId, ownerUserId: userId },
      include: {
        options: { where: { archivedAt: null }, orderBy: { sortOrder: 'asc' } },
        factors: { orderBy: { sortOrder: 'asc' } },
      },
    });
    const head = this.header(d, at);
    if (kind === 'ASSUMPTIONS_CSV') {
      const rows = await this.prisma.decisionAssumption.findMany({
        where: { decisionSpaceId: decisionId },
        include: { variable: true, option: true, scenario: true },
        orderBy: [{ variable: { sortOrder: 'asc' } }, { createdAt: 'asc' }],
      });
      return Buffer.from(
        toCsv(
          [
            'scope',
            'variable',
            'key',
            'option',
            'status',
            'value',
            'unit',
            'currency',
            'source',
            'notes',
            'updated_at',
          ],
          rows.map((a) => [
            a.scenario ? `Scenario: ${a.scenario.name}` : 'Baseline',
            a.variable.label,
            a.variable.key,
            a.option?.name ?? '',
            a.status,
            scalar(a.valueJson),
            a.variable.unit ?? '',
            a.variable.currencyCode ?? '',
            a.sourceDescription ?? '',
            a.notes ?? '',
            a.updatedAt.toISOString(),
          ]),
          head,
        ),
        'utf8',
      );
    }
    const all = await this.snapshots(decisionId);
    if (kind === 'SNAPSHOTS_CSV') {
      const rows = all.flatMap((s) =>
        leaves(s.result).map(([path, value]) => [
          s.id,
          s.runId,
          s.scenarioName ?? 'Baseline',
          s.optionName ?? '',
          `${s.modelId}@${s.modelVersion}`,
          s.engineVersion,
          s.status,
          s.currency ?? '',
          s.calculatedAt,
          s.inputHash,
          path,
          value,
        ]),
      );
      return Buffer.from(
        toCsv(
          [
            'snapshot',
            'run',
            'scenario',
            'option',
            'model',
            'engine',
            'status',
            'currency',
            'calculated_at',
            'input_hash',
            'result_path',
            'result_value',
          ],
          rows,
          [
            ...head,
            `Calculations listed newest first (up to ${MAX_SNAPSHOTS}); each is an immutable record.`,
          ],
        ),
        'utf8',
      );
    }
    if (kind === 'COMPARISON_CSV') {
      const rows = this.latest(all).flatMap((s) =>
        metricsFor(s.modelId, s.result).map((m) => [
          s.scenarioName ?? 'Baseline',
          s.optionName ?? '(whole decision)',
          m.label,
          readMetric(s.result, m.key) ?? '',
          s.currency ?? '',
          `${s.modelId}@${s.modelVersion}`,
          s.engineVersion,
          s.calculatedAt,
        ]),
      );
      return Buffer.from(
        toCsv(
          ['scenario', 'option', 'measure', 'value', 'currency', 'model', 'engine', 'calculated_at'],
          rows,
          [
            ...head,
            'Latest successful calculation per scenario and option. Compare only rows with the same currency and horizon.',
          ],
        ),
        'utf8',
      );
    }
    return this.summaryPdf(d, all, at);
  }

  private async summaryPdf(
    d: Awaited<ReturnType<PrismaService['decisionSpace']['findFirstOrThrow']>> & {
      options: Array<{ name: string }>;
      factors: Array<{ name: string; weight: number | null }>;
    },
    all: SnapshotDto[],
    at: Date,
  ): Promise<Buffer> {
    const assumptions = await this.prisma.decisionAssumption.findMany({
      where: { decisionSpaceId: d.id, scenarioId: null },
      include: { variable: true, option: true },
      orderBy: { variable: { sortOrder: 'asc' } },
    });
    const outcome = await this.prisma.decisionOutcome.findFirst({
      where: { decisionSpaceId: d.id, supersededAt: null },
      include: { selectedOption: true },
    });
    const L: PdfLine[] = [
      { text: d.title, size: 20, bold: true },
      { text: `${d.category} decision - ${d.status} - generated ${at.toISOString().slice(0, 10)}`, size: 9 },
      { text: 'Projections from your own assumptions, not predictions or advice.', size: 9 },
    ];
    if (d.description) L.push({ text: d.description, gap: 8 });
    L.push({ text: 'Options', size: 13, bold: true, gap: 14 });
    d.options.forEach((o) => L.push({ text: `- ${o.name}` }));
    if (d.factors.length) {
      L.push({ text: 'Factors (your own importance, 1-10)', size: 13, bold: true, gap: 14 });
      d.factors.forEach((f) => L.push({ text: `- ${f.name}${f.weight ? ` (${f.weight}/10)` : ''}` }));
    }
    L.push({ text: 'Baseline assumptions', size: 13, bold: true, gap: 14 });
    if (assumptions.length === 0) L.push({ text: 'None recorded.' });
    for (const a of assumptions) {
      const v = a.status === 'UNKNOWN' ? 'unknown' : scalar(a.valueJson);
      L.push({
        text: `- ${a.variable.label}${a.option ? ` [${a.option.name}]` : ''}: ${v}${a.variable.unit ? ` ${a.variable.unit}` : ''} (${a.status.toLowerCase()})`,
      });
    }
    const latest = this.latest(all);
    L.push({ text: 'Latest results', size: 13, bold: true, gap: 14 });
    if (latest.length === 0) L.push({ text: 'No calculation has been run yet.' });
    for (const s of latest) {
      L.push({
        text: `${s.scenarioName ?? 'Baseline'} - ${s.optionName ?? 'whole decision'}`,
        bold: true,
        gap: 6,
      });
      L.push({
        text: `Model ${s.modelId} v${s.modelVersion}, engine ${s.engineVersion}, calculated ${s.calculatedAt}${s.currency ? `, ${s.currency}` : ''}`,
        size: 8,
      });
      for (const m of metricsFor(s.modelId, s.result)) {
        const v = readMetric(s.result, m.key);
        if (v !== null) L.push({ text: `${m.label}: ${v}` });
      }
      for (const w of s.warnings) L.push({ text: `Warning: ${w.message}`, size: 9 });
    }
    const limits = [...new Set(latest.flatMap((s) => s.explanation.limitations))];
    if (limits.length) {
      L.push({ text: 'Limitations', size: 13, bold: true, gap: 14 });
      limits.forEach((t) => L.push({ text: `- ${t}`, size: 9 }));
    }
    if (outcome) {
      L.push({ text: 'Your recorded choice', size: 13, bold: true, gap: 14 });
      L.push({
        text: `${outcome.selectedOption.name}, decided ${outcome.decidedAt.toISOString().slice(0, 10)}${outcome.confidence ? `, confidence ${outcome.confidence}/5 (self-reported)` : ''}`,
      });
      if (outcome.rationale) L.push({ text: `Why: ${outcome.rationale}` });
    }
    return buildPdf(`${d.title} - decision summary`, L);
  }

  onModuleInit() {
    if (this.env.NODE_ENV === 'test') return;
    this.timer = setInterval(() => void this.purgeExpired().catch(() => undefined), HOUR_MS);
    this.timer.unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }
}
