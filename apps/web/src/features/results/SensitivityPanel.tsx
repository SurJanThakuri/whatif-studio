import { useMutation, useQuery } from '@tanstack/react-query';
import { lazy, Suspense, useState } from 'react';
import type { DecisionDto, SensitivityResponseDto } from '@whatif/contracts';
import { Alert, Button, Card, SelectField, TextField } from '@/components/ui';
import { apiRequest, ApiError } from '@/lib/api';
import { useScenarios } from '../scenarios/queries';
import { formatValue } from './metrics';

const EChart = lazy(() => import('./EChart'));
const d = (id: string) => `/decisions/${id}`;

type Options = import('@whatif/contracts').SensitivityOptionsDto;

const errText = (e: unknown) =>
  e instanceof ApiError ? (e.fields[0]?.message ?? e.message) : 'Something went wrong. Please try again.';
const num = (v: string | null) => (v === null ? null : Number(v));

/**
 * Sensitivity: how much a result moves when ONE assumption changes and everything else is held fixed. Always
 * labelled as not a forecast; nothing here is a probability.
 */
export function SensitivityPanel({ decision }: { decision: DecisionDto }) {
  const scenarios = useScenarios(decision.id);
  const [scenarioId, setScenarioId] = useState('');
  const [optionId, setOptionId] = useState('');
  const [metric, setMetric] = useState('');
  const [mode, setMode] = useState<'rank' | 'sweep'>('rank');
  const [percent, setPercent] = useState('10');
  const [field, setField] = useState('');
  const [low, setLow] = useState('');
  const [high, setHigh] = useState('');
  const [steps, setSteps] = useState('7');

  const options = useQuery({
    queryKey: ['decision', decision.id, 'sensitivity-options', scenarioId],
    queryFn: ({ signal }) =>
      apiRequest<Options>(
        'GET',
        `${d(decision.id)}/sensitivity/options${scenarioId ? `?scenarioId=${scenarioId}` : ''}`,
        undefined,
        signal,
      ),
    retry: false,
  });
  const run = useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      apiRequest<SensitivityResponseDto>('POST', `${d(decision.id)}/sensitivity`, body),
  });

  const targets = options.data?.targets ?? [];
  const target = targets.find((t) => (t.optionId ?? '') === optionId) ?? targets[0];
  const metricKey = target?.metrics.find((m) => m.key === metric)?.key ?? target?.metrics[0]?.key ?? '';
  const param = target?.parameters.find((p) => p.field === field) ?? target?.parameters[0];
  const currency = options.data?.currency ?? null;
  const out = run.data;

  const analyse = () => {
    if (!target || !metricKey) return;
    const common = { scenarioId: scenarioId || null, optionId: target.optionId, metric: metricKey };
    if (mode === 'rank') run.mutate({ mode, ...common, changePercent: Number(percent) });
    else if (param)
      run.mutate({
        mode,
        ...common,
        field: param.field,
        low: low || '0',
        high: high || param.baseValue,
        steps: Number(steps),
      });
  };

  return (
    <Card>
      <h2 className="text-lg font-semibold">What matters most</h2>
      <p className="mt-1 text-sm text-ink-700">
        Change one assumption at a time and see how much the result moves. This shows how sensitive the
        calculation is — it is not a forecast and says nothing about how likely any value is.
      </p>
      {options.error && (
        <div className="mt-3">
          <Alert tone="info">
            {options.error instanceof ApiError && options.error.code === 'NOT_READY'
              ? 'Complete the required assumptions first; sensitivity uses the same inputs as a calculation.'
              : options.error instanceof ApiError && options.error.code === 'NO_MODEL'
                ? 'This kind of decision has no calculation model, so there is nothing to analyse.'
                : errText(options.error)}
          </Alert>
        </div>
      )}
      {options.isPending && (
        <p role="status" className="mt-3 text-sm text-ink-700">
          Loading…
        </p>
      )}
      {target && (
        <form
          className="mt-4 grid gap-3 sm:grid-cols-2"
          onSubmit={(e) => {
            e.preventDefault();
            analyse();
          }}
        >
          <SelectField
            label="Based on"
            value={scenarioId}
            onChange={(e) => {
              setScenarioId(e.target.value);
              run.reset();
            }}
          >
            <option value="">Baseline</option>
            {(scenarios.data?.scenarios ?? [])
              .filter((s) => s.status === 'ACTIVE')
              .map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
          </SelectField>
          {targets.length > 1 || target.optionId ? (
            <SelectField
              label="Option"
              value={target.optionId ?? ''}
              onChange={(e) => setOptionId(e.target.value)}
            >
              {targets.map((t) => (
                <option key={t.optionId ?? 'all'} value={t.optionId ?? ''}>
                  {t.optionName ?? 'Whole decision'}
                </option>
              ))}
            </SelectField>
          ) : null}
          <SelectField label="Result to watch" value={metricKey} onChange={(e) => setMetric(e.target.value)}>
            {target.metrics.map((m) => (
              <option key={m.key} value={m.key}>
                {m.label}
              </option>
            ))}
          </SelectField>
          <SelectField
            label="Question"
            value={mode}
            onChange={(e) => setMode(e.target.value as 'rank' | 'sweep')}
          >
            <option value="rank">Which assumptions move the result most?</option>
            <option value="sweep">What if one assumption takes other values?</option>
          </SelectField>
          {mode === 'rank' ? (
            <TextField
              label="Change each input by (±%)"
              hint="1 to 50"
              inputMode="decimal"
              value={percent}
              onChange={(e) => setPercent(e.target.value)}
            />
          ) : (
            <>
              <SelectField
                label="Assumption to vary"
                value={param?.field ?? ''}
                onChange={(e) => setField(e.target.value)}
              >
                {target.parameters.map((p) => (
                  <option key={p.field} value={p.field}>
                    {p.label} (now {p.baseValue}
                    {p.kind === 'percent' ? '%' : ''})
                  </option>
                ))}
              </SelectField>
              <TextField
                label="From"
                inputMode="decimal"
                value={low}
                placeholder="0"
                onChange={(e) => setLow(e.target.value)}
              />
              <TextField
                label="To"
                inputMode="decimal"
                value={high}
                placeholder={param?.baseValue}
                onChange={(e) => setHigh(e.target.value)}
              />
              <TextField
                label="Number of values (3–21)"
                inputMode="numeric"
                value={steps}
                onChange={(e) => setSteps(e.target.value)}
              />
            </>
          )}
          <div className="sm:col-span-2">
            <Button type="submit" loading={run.isPending}>
              Analyse
            </Button>
          </div>
        </form>
      )}
      {run.error && (
        <div className="mt-3">
          <Alert tone="error">{errText(run.error)}</Alert>
        </div>
      )}

      {out?.rank && (
        <div className="mt-5 space-y-3">
          <h3 className="text-base font-semibold">
            Which assumptions move the result most{out.optionName ? ` — ${out.optionName}` : ''}
          </h3>
          <p className="text-sm text-ink-700">
            Result now: <strong>{formatValue(out.rank.baseMetric, 'money', currency)}</strong>.{' '}
            {out.rank.method}
          </p>
          {out.rank.rows.length > 0 && out.rank.rows.some((r) => r.range !== null) && (
            <Suspense
              fallback={
                <p role="status" className="text-sm text-ink-500">
                  Loading chart…
                </p>
              }
            >
              <EChart
                categories={out.rank.rows.map((r) => r.label)}
                series={[
                  { name: 'Swing in the result', type: 'bar', data: out.rank.rows.map((r) => num(r.range)) },
                ]}
                yLabel={currency ?? ''}
                ariaLabel={`Swing in the result for each assumption. Largest: ${out.rank.rows[0]!.label}.`}
              />
            </Suspense>
          )}
          <div className="overflow-auto">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">
                Effect of changing each assumption by {out.rank.changePercent}%
              </caption>
              <thead>
                <tr>
                  {[
                    'Assumption',
                    'Now',
                    `Result at −${out.rank.changePercent}%`,
                    `Result at +${out.rank.changePercent}%`,
                    'Swing',
                    '',
                  ].map((h, i) => (
                    <th key={i} scope="col" className="px-2 py-1 font-semibold">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {out.rank.rows.map((r) => (
                  <tr key={r.field} className="border-t border-line">
                    <th scope="row" className="px-2 py-1 font-normal">
                      {r.label}
                    </th>
                    <td className="px-2 py-1">
                      {r.baseValue}
                      {r.kind === 'percent' ? '%' : ''}
                    </td>
                    <td className="px-2 py-1">
                      {r.low.metric === null
                        ? (r.low.problem ?? 'Not allowed')
                        : formatValue(r.low.metric, 'money', currency)}
                    </td>
                    <td className="px-2 py-1">
                      {r.high.metric === null
                        ? (r.high.problem ?? 'Not allowed')
                        : formatValue(r.high.metric, 'money', currency)}
                    </td>
                    <td className="px-2 py-1 font-medium">
                      {r.range === null ? 'Not available' : formatValue(r.range, 'money', currency)}
                    </td>
                    <td className="px-2 py-1">{r.highImpact && <strong>High impact</strong>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {out.rank.skippedZero.length > 0 && (
            <p className="text-sm text-ink-700">
              Not varied because their value is 0 (a percentage of 0 is 0): {out.rank.skippedZero.join(', ')}.
            </p>
          )}
          {out.rank.rows.some((r) => r.highImpact) && (
            <Alert tone="info">
              A small change in{' '}
              {out.rank.rows
                .filter((r) => r.highImpact)
                .map((r) => r.label.toLowerCase())
                .join(', ')}{' '}
              moves the result a lot. It is worth checking how sure you are about{' '}
              {out.rank.rows.filter((r) => r.highImpact).length === 1 ? 'that value' : 'those values'}.
            </Alert>
          )}
        </div>
      )}

      {out?.sweep && (
        <div className="mt-5 space-y-3">
          <h3 className="text-base font-semibold">
            {out.sweep.label} versus the result{out.optionName ? ` — ${out.optionName}` : ''}
          </h3>
          <p className="text-sm text-ink-700">
            Only <strong>{out.sweep.label}</strong> changed (from {out.sweep.points[0]?.value} to{' '}
            {out.sweep.points[out.sweep.points.length - 1]?.value}). Held constant:{' '}
            {out.sweep.heldConstant.length > 0
              ? out.sweep.heldConstant.map((h) => `${h.label} ${h.value}`).join('; ')
              : 'nothing else was provided'}
            .
            {out.sweep.impact && (
              <>
                {' '}
                The result ranges from {formatValue(out.sweep.impact.min, 'money', currency)} to{' '}
                {formatValue(out.sweep.impact.max, 'money', currency)}.
              </>
            )}
          </p>
          <Suspense
            fallback={
              <p role="status" className="text-sm text-ink-500">
                Loading chart…
              </p>
            }
          >
            <EChart
              categories={out.sweep.points.map((p) => p.value)}
              series={[{ name: 'Result', type: 'line', data: out.sweep.points.map((p) => num(p.metric)) }]}
              yLabel={currency ?? ''}
              xLabel={out.sweep.label}
              ariaLabel={`Result as ${out.sweep.label} changes, from ${out.sweep.points[0]?.value} to ${out.sweep.points[out.sweep.points.length - 1]?.value}.`}
            />
          </Suspense>
          <div className="max-h-80 overflow-auto">
            <table className="w-full text-left text-sm">
              <caption className="sr-only">Result for each tested value of {out.sweep.label}</caption>
              <thead>
                <tr>
                  <th scope="col" className="px-2 py-1 font-semibold">
                    {out.sweep.label}
                  </th>
                  <th scope="col" className="px-2 py-1 font-semibold">
                    Result
                  </th>
                </tr>
              </thead>
              <tbody>
                {out.sweep.points.map((p) => (
                  <tr key={p.value} className="border-t border-line">
                    <th scope="row" className="px-2 py-1 font-normal">
                      {p.value}
                    </th>
                    <td className="px-2 py-1">
                      {p.metric === null
                        ? (p.problem ?? 'Not allowed')
                        : formatValue(p.metric, 'money', currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
      {out && <p className="mt-4 text-sm text-ink-500">{out.note}</p>}
    </Card>
  );
}
