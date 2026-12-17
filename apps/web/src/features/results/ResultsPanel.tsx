import { useQueries } from '@tanstack/react-query';
import { lazy, Suspense, useMemo, useState } from 'react';
import type { DecisionDto } from '@whatif/contracts';
import { Alert, Button, Card, SelectField } from '@/components/ui';
import { scenariosApi } from '../scenarios/api';
import { resultsKey, useCalculate, useScenarios } from '../scenarios/queries';
import { ExportCard } from '../exports/ExportCard';
import { ExplainCard } from '../ai/AiParts';
import { ProvenanceCard } from './ProvenanceCard';
import { SensitivityPanel } from './SensitivityPanel';
import { blockers, formatValue, metricChoices, viewOf, type Scalar, type Source } from './metrics';

const EChart = lazy(() => import('./EChart'));

const BASE = 'baseline';

function Missing({
  decisionId,
  scenarioId,
  name,
}: {
  decisionId: string;
  scenarioId: string | null;
  name: string;
}) {
  const calc = useCalculate(decisionId, scenarioId);
  return (
    <li className="flex flex-wrap items-center gap-2 py-1">
      <span>
        {name}: <strong>not calculated yet</strong>
      </span>
      <Button variant="secondary" loading={calc.isPending} onClick={() => calc.mutate()}>
        Calculate<span className="sr-only"> {name}</span>
      </Button>
      {calc.error && <span className="text-sm text-bad">{calc.error.message}</span>}
    </li>
  );
}

const num = (v: string | number | null) =>
  v === null ? null : Number.isFinite(Number(v)) ? Number(v) : null;

/** Compare the latest calculations of the baseline and scenarios: chart, summary and a table of the same numbers. */
export function ResultsPanel({ decision }: { decision: DecisionDto }) {
  const scenarios = useScenarios(decision.id);
  const active = useMemo(
    () => scenarios.data?.scenarios.filter((s) => s.status === 'ACTIVE') ?? [],
    [scenarios.data],
  );
  const entries = useMemo(
    () => [
      { id: BASE, scenarioId: null as string | null, name: 'Baseline' },
      ...active.map((s) => ({ id: s.id, scenarioId: s.id as string | null, name: s.name })),
    ],
    [active],
  );
  const queries = useQueries({
    queries: entries.map((e) => ({
      queryKey: resultsKey(decision.id, e.scenarioId),
      queryFn: ({ signal }: { signal: AbortSignal }) =>
        scenariosApi.results(decision.id, e.scenarioId, signal),
      enabled: scenarios.isSuccess,
    })),
  });
  const [picked, setPicked] = useState<string[] | null>(null);
  const [metric, setMetric] = useState('timeline');

  if (scenarios.isPending || queries.some((q) => q.isPending))
    return (
      <p role="status" className="p-4 text-ink-700">
        Loading results…
      </p>
    );
  if (scenarios.error || queries.some((q) => q.error))
    return (
      <Card>
        <Alert tone="error">Couldn’t load the results.</Alert>
        <Button
          className="mt-3"
          variant="secondary"
          onClick={() => {
            void scenarios.refetch();
            queries.forEach((q) => void q.refetch());
          }}
        >
          Try again
        </Button>
      </Card>
    );

  const all = entries.map((e, i) => {
    const data = queries[i]!.data!;
    const views = (data.latest?.snapshots ?? [])
      .map(viewOf)
      .filter((v): v is NonNullable<ReturnType<typeof viewOf>> => v !== null);
    const source: Source | null =
      data.latest && views.length > 0
        ? {
            id: e.id,
            name: e.name,
            stale: data.stale,
            currency: views.find((v) => v.currency)?.currency ?? null,
            horizonMonths: Math.max(...views.map((v) => v.horizonMonths)),
            views,
          }
        : null;
    return { ...e, data, source };
  });
  const available = all.filter((a) => a.source);
  const missing = all.filter((a) => !a.data.latest);
  const selectedIds = picked ?? available.map((a) => a.id);
  const sources = available.filter((a) => selectedIds.includes(a.id)).map((a) => a.source!);

  if (available.length === 0)
    return (
      <Card>
        <h2 className="text-lg font-semibold">Results</h2>
        <p className="mt-2 text-sm text-ink-700">
          {decision.category === 'CUSTOM'
            ? 'Custom decisions don’t have a calculation model yet, so there is nothing to chart. Compare your factors instead.'
            : 'Nothing to show yet. Fill in the required assumptions, then calculate.'}
        </p>
        {decision.category !== 'CUSTOM' && (
          <ul className="mt-3 text-sm">
            {missing.map((m) => (
              <Missing key={m.id} decisionId={decision.id} scenarioId={m.scenarioId} name={m.name} />
            ))}
          </ul>
        )}
      </Card>
    );

  const choices = metricChoices(sources);
  const chosen = choices.find((c) => c.key === metric) ?? choices[0]!;
  const problems = blockers(sources);
  const stale = sources.filter((s) => s.stale);
  const currency = sources.find((s) => s.currency)?.currency ?? null;
  const horizon = sources[0]?.horizonMonths ?? 0;
  const multi = sources.length > 1;

  // ---- data for the chart and table ----
  let table: { caption: string; head: string[]; rows: string[][] } | null = null;
  let chart: {
    categories: Array<string | number>;
    series: Array<{ name: string; type: 'line' | 'bar'; data: Array<number | null> }>;
    xLabel?: string;
  } | null = null;
  let summary = '';

  if (problems.length === 0 && sources.length > 0) {
    if (chosen.kind === 'timeline') {
      const labels: string[] = [];
      const lines = sources.flatMap((s, si) =>
        s.views.flatMap((v) =>
          v.timelines.map((t) => {
            if (!labels.includes(t.label)) labels.push(t.label);
            return {
              name: multi ? `${t.label} (${s.name})` : t.label,
              t,
              colorIndex: labels.indexOf(t.label),
              dash: (['solid', 'dashed', 'dotted'] as const)[si % 3]!,
            };
          }),
        ),
      );
      const xs = lines[0]?.t.xs ?? [];
      chart = {
        categories: xs,
        xLabel: 'Month',
        series: lines.map((l) => ({
          name: l.name,
          type: 'line' as const,
          data: l.t.values.map((v) => num(v)),
          colorIndex: l.colorIndex,
          dash: l.dash,
        })),
      };
      table = {
        caption: `${chosen.label}${currency ? ` (${currency})` : ''}, by month`,
        head: ['Month', ...lines.map((l) => l.name)],
        rows: xs.map((x, i) => [String(x), ...lines.map((l) => l.t.values[i] ?? '')]),
      };
      const ends = lines
        .map((l) => ({ name: l.name, v: num(l.t.values[l.t.values.length - 1] ?? null) }))
        .filter((e): e is { name: string; v: number } => e.v !== null);
      if (ends.length > 0) {
        const hi = ends.reduce((a, b) => (b.v > a.v ? b : a));
        const lo = ends.reduce((a, b) => (b.v < a.v ? b : a));
        summary =
          ends.length === 1
            ? `${hi.name} ends month ${xs[xs.length - 1]} at ${formatValue(hi.v, 'money', currency)}.`
            : `At month ${xs[xs.length - 1]}, ${hi.name} is highest (${formatValue(hi.v, 'money', currency)}) and ${lo.name} is lowest (${formatValue(lo.v, 'money', currency)}).`;
      }
    } else {
      const kind = chosen.kind as Scalar['kind'];
      const itemNames = [
        ...new Set(sources.flatMap((s) => s.views.flatMap((v) => v.scalars.map((x) => x.item)))),
      ];
      const cell = (s: Source, item: string) =>
        s.views
          .flatMap((v) => v.scalars)
          .find((x) => x.item === item)
          ?.metrics.find((m) => m.key === chosen.key);
      chart =
        kind === 'money'
          ? {
              categories: itemNames,
              series: sources.map((s) => ({
                name: s.name,
                type: 'bar' as const,
                data: itemNames.map((i) => num(cell(s, i)?.value ?? null)),
              })),
            }
          : null;
      table = {
        caption: `${chosen.label}${kind === 'money' && currency ? ` (${currency})` : ''}`,
        head: ['', ...sources.map((s) => s.name)],
        rows: itemNames.map((item) => [
          item,
          ...sources.map((s) => {
            const m = cell(s, item);
            return m ? formatValue(m.value, m.kind, s.currency, m.whenNull) : 'Not available';
          }),
        ]),
      };
      if (kind === 'money') {
        const flat = itemNames
          .flatMap((item) => sources.map((s) => ({ item, s: s.name, v: num(cell(s, item)?.value ?? null) })))
          .filter((e): e is { item: string; s: string; v: number } => e.v !== null);
        if (flat.length > 1) {
          const hi = flat.reduce((a, b) => (b.v > a.v ? b : a));
          const lo = flat.reduce((a, b) => (b.v < a.v ? b : a));
          const where = (e: { item: string; s: string }) => (multi ? `${e.item} (${e.s})` : e.item);
          summary = `${chosen.label}: highest is ${where(hi)} at ${formatValue(hi.v, 'money', currency)}; lowest is ${where(lo)} at ${formatValue(lo.v, 'money', currency)}.`;
        }
      } else summary = `${chosen.label} for each option is listed in the table.`;
    }
  }

  const firstSnapshot = available.find((a) => selectedIds.includes(a.id))?.data.latest?.snapshots[0];
  const explanation = firstSnapshot?.explanation;
  const ariaLabel = `${chosen.label} chart. ${summary}`;

  return (
    <div className="space-y-4">
      <Card>
        <h2 className="text-lg font-semibold">Results</h2>
        <p className="mt-1 text-sm text-ink-700">
          Compare the latest calculation of the baseline and your scenarios. These are projections from your
          own assumptions, not predictions.
        </p>
        <fieldset className="mt-3">
          <legend className="text-sm font-medium">Compare</legend>
          <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
            {all.map((a) => (
              <label
                key={a.id}
                className={`flex min-h-11 items-center gap-2 text-sm ${a.source ? '' : 'text-ink-500'}`}
              >
                <input
                  type="checkbox"
                  disabled={!a.source}
                  checked={Boolean(a.source) && selectedIds.includes(a.id)}
                  onChange={(e) =>
                    setPicked(
                      e.target.checked ? [...selectedIds, a.id] : selectedIds.filter((x) => x !== a.id),
                    )
                  }
                />
                {a.name}
                {a.source?.stale ? ' (out of date)' : ''}
                {!a.data.latest ? ' (not calculated)' : ''}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="mt-3 max-w-md">
          <SelectField label="Metric" value={chosen.key} onChange={(e) => setMetric(e.target.value)}>
            {choices.map((c) => (
              <option key={c.key} value={c.key}>
                {c.label}
              </option>
            ))}
          </SelectField>
        </div>
      </Card>

      {missing.length > 0 && (
        <Card>
          <ul className="text-sm">
            {missing.map((m) => (
              <Missing key={m.id} decisionId={decision.id} scenarioId={m.scenarioId} name={m.name} />
            ))}
          </ul>
        </Card>
      )}

      {stale.length > 0 && (
        <Alert tone="info">
          Out of date: {stale.map((s) => s.name).join(', ')}. The inputs changed after these were calculated,
          so their numbers may no longer apply. Recalculate in the Assumptions tab.
        </Alert>
      )}
      {problems.map((p) => (
        <Alert key={p.code} tone="error">
          {p.message}
        </Alert>
      ))}
      {sources.length === 0 && <Alert tone="info">Choose at least one result to compare.</Alert>}

      {table && (
        <Card>
          <h3 className="text-base font-semibold">{chosen.label}</h3>
          <p className="mt-1 text-sm text-ink-700">
            {currency ? `Currency: ${currency}. ` : ''}Horizon: {horizon} months.
            {chosen.kind === 'timeline' ? ' Months are counted from the start of the projection.' : ''}
          </p>
          {summary && <p className="mt-2 text-sm">{summary}</p>}
          {chart && chart.series.length > 0 && (
            <div className="mt-3">
              <Suspense
                fallback={
                  <p role="status" className="text-sm text-ink-500">
                    Loading chart…
                  </p>
                }
              >
                <EChart
                  categories={chart.categories}
                  series={chart.series}
                  yLabel={currency ?? ''}
                  xLabel={chart.xLabel}
                  ariaLabel={ariaLabel}
                />
              </Suspense>
            </div>
          )}
          <details className="mt-3" open>
            <summary className="min-h-11 cursor-pointer py-2 text-sm font-semibold">
              Table of the same numbers
            </summary>
            <div className="max-h-96 overflow-auto">
              <table className="w-full text-left text-sm">
                <caption className="sr-only">{table.caption}</caption>
                <thead>
                  <tr>
                    {table.head.map((h, i) => (
                      <th
                        key={`${h}-${i}`}
                        scope="col"
                        className="sticky top-0 bg-surface px-2 py-1 font-semibold"
                      >
                        {h || 'Option'}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {table.rows.map((row, r) => (
                    <tr key={r} className="border-t border-line">
                      {row.map((c, i) =>
                        i === 0 ? (
                          <th key={i} scope="row" className="px-2 py-1 font-normal">
                            {c}
                          </th>
                        ) : (
                          <td key={i} className="px-2 py-1">
                            {c}
                          </td>
                        ),
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </Card>
      )}

      <ProvenanceCard
        snapshots={available.find((a) => selectedIds.includes(a.id))?.data.latest?.snapshots ?? []}
      />
      {decision.category !== 'CUSTOM' && <SensitivityPanel decision={decision} />}
      <ExportCard decisionId={decision.id} />
      {firstSnapshot && <ExplainCard decisionId={decision.id} snapshot={firstSnapshot} />}

      {explanation && (
        <Card>
          <details>
            <summary className="min-h-11 cursor-pointer py-2 text-sm font-semibold">
              How these numbers are made
            </summary>
            <div className="space-y-3 text-sm text-ink-700">
              {explanation.formulas.length > 0 && (
                <div>
                  <h4 className="font-semibold text-ink-900">Formulas</h4>
                  <ul className="list-disc pl-5">
                    {explanation.formulas.map((f) => (
                      <li key={f}>{f}</li>
                    ))}
                  </ul>
                </div>
              )}
              {explanation.assumptions.length > 0 && (
                <div>
                  <h4 className="font-semibold text-ink-900">Assumed</h4>
                  <ul className="list-disc pl-5">
                    {explanation.assumptions.map((f) => (
                      <li key={f}>{f}</li>
                    ))}
                  </ul>
                </div>
              )}
              {explanation.limitations.length > 0 && (
                <div>
                  <h4 className="font-semibold text-ink-900">Limits</h4>
                  <ul className="list-disc pl-5">
                    {explanation.limitations.map((f) => (
                      <li key={f}>{f}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </details>
        </Card>
      )}
    </div>
  );
}
