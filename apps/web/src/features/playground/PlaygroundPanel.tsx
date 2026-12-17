import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import type { DecisionDto, PlaygroundDto } from '@whatif/contracts';
import { Alert, Button, Card } from '@/components/ui';
import { decisionKey } from '../decisions/queries';
import type { Section } from '../decisions/workspace/types';
import { inputsApi } from '../inputs/api';
import { useVariables } from '../inputs/queries';
import type { ChartSeries } from '../results/EChart';
import { scenariosApi } from '../scenarios/api';
import { playgroundApi } from './api';
import { boardOf, changesOf, dialsOf, fmtMoney, ranked, toValueText, type Board, type Dial } from './model';

const EChart = lazy(() => import('../results/EChart'));

/** Same palette as the chart, so a card and its line share a colour. */
const COLORS = ['#1d4ed8', '#c2410c', '#047857', '#7e22ce', '#be123c'];
const MEDALS = ['🥇', '🥈', '🥉'];

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

const fmtDial = (d: Dial, n: number, currency: string | null) =>
  d.kind === 'percent' ? `${n.toFixed(1)}%` : fmtMoney(n, currency);

function DialControl({
  dial,
  value,
  currency,
  onChange,
}: {
  dial: Dial;
  value: number;
  currency: string | null;
  onChange: (n: number) => void;
}) {
  const changed = value !== dial.base;
  const id = `dial-${dial.id}`;
  return (
    <div className={`rounded-lg border p-3 ${changed ? 'border-brand-700 bg-brand-50' : 'border-line'}`}>
      <div className="flex items-baseline justify-between gap-2">
        <label htmlFor={id} className="text-sm font-medium">
          {dial.label}
          {dial.optionName && <span className="text-ink-500"> · {dial.optionName}</span>}
        </label>
        <output htmlFor={id} className="text-sm font-semibold tabular-nums">
          {fmtDial(dial, value, currency)}
        </output>
      </div>
      <input
        id={id}
        type="range"
        min={dial.min}
        max={dial.max}
        step={dial.step}
        value={value}
        aria-valuetext={fmtDial(dial, value, currency)}
        onChange={(e) => onChange(Number(e.target.value))}
        className="mt-2 h-6 w-full cursor-pointer accent-brand-700"
      />
      <div className="mt-1 flex items-center justify-between text-xs text-ink-500">
        <span>Saved: {fmtDial(dial, dial.base, currency)}</span>
        {changed && (
          <button
            type="button"
            onClick={() => onChange(dial.base)}
            className="min-h-6 font-medium text-brand-700 underline"
          >
            Undo<span className="sr-only"> {dial.label}</span>
          </button>
        )}
      </div>
    </div>
  );
}

function Scoreboard({ board, base }: { board: Board; base: Board }) {
  const order = ranked(board);
  // Bars show where each option sits between the worst and the best, so a negative result never looks "big".
  const nums = order.flatMap((e) => (e.value === null ? [] : [e.value]));
  const lo = Math.min(0, ...nums);
  const hi = Math.max(0, ...nums);
  const span = Math.max(1, hi - lo);
  const high = board.headline?.higherIsBetter !== false;
  const dir = board.headline?.higherIsBetter === false ? -1 : 1;
  return (
    <ol className="space-y-2" aria-label={`Ranking by ${board.headline?.label}`}>
      {order.map((e, i) => {
        const color = COLORS[base.entries.findIndex((b) => b.name === e.name) % COLORS.length] ?? COLORS[0];
        const before = base.entries.find((b) => b.name === e.name)?.value ?? null;
        const delta = e.value !== null && before !== null ? e.value - before : null;
        const good = delta !== null && delta * dir > 0;
        return (
          <li
            key={e.name}
            className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-card border border-line bg-surface p-3"
            style={{ borderLeft: `6px solid ${color}` }}
          >
            <span aria-label={`Rank ${i + 1}`} className="w-8 text-center text-2xl" title={`Rank ${i + 1}`}>
              {e.value === null ? '—' : (MEDALS[i] ?? `#${i + 1}`)}
            </span>
            <h3 className="min-w-0 flex-1 basis-40 font-semibold">{e.name}</h3>
            {e.problem ? (
              <p className="basis-full text-sm text-bad sm:basis-auto">{e.problem}</p>
            ) : (
              <>
                <div
                  className="h-3 basis-full overflow-hidden rounded-full bg-canvas sm:basis-40"
                  aria-hidden="true"
                >
                  <div
                    className="h-full rounded-full transition-[width] duration-300 motion-reduce:transition-none"
                    style={{
                      width: `${Math.max(3, ((high ? (e.value ?? 0) - lo : hi - (e.value ?? 0)) / span) * 100)}%`,
                      background: color,
                    }}
                  />
                </div>
                <div className="ml-auto min-w-36 text-right">
                  <p className="text-xl font-semibold tabular-nums">{fmtMoney(e.value ?? 0, e.currency)}</p>
                  {delta !== null && delta !== 0 ? (
                    <p className={`text-sm font-medium ${good ? 'text-ok' : 'text-bad'}`}>
                      {delta > 0 ? '▲' : '▼'} {fmtMoney(Math.abs(delta), e.currency)}{' '}
                      <span className="font-normal text-ink-500">vs. saved</span>
                    </p>
                  ) : (
                    <p className="text-xs text-ink-500">{board.headline?.label}</p>
                  )}
                </div>
              </>
            )}
          </li>
        );
      })}
    </ol>
  );
}

function Chart({ board, base, changed }: { board: Board; base: Board; changed: boolean }) {
  const { categories, series } = useMemo(() => {
    const first =
      board.entries.find((e) => e.months.length > 0) ?? base.entries.find((e) => e.months.length > 0);
    const cats = first?.months ?? [];
    const s: ChartSeries[] = [];
    base.entries.forEach((b, i) => {
      const now = board.entries.find((e) => e.name === b.name);
      if (changed && b.line.length > 0)
        s.push({
          name: `${b.name} (saved)`,
          type: 'line',
          data: b.line,
          colorIndex: i,
          dash: 'dashed',
          faded: true,
        });
      if (now && now.line.length > 0) s.push({ name: b.name, type: 'line', data: now.line, colorIndex: i });
    });
    return { categories: cats, series: s };
  }, [board, base, changed]);
  if (series.length === 0) return null;
  return (
    <Suspense fallback={<p className="p-4 text-ink-700">Loading chart…</p>}>
      <EChart
        categories={categories}
        series={series}
        yLabel={board.timelineLabel}
        xLabel="Month"
        ariaLabel={`${board.timelineLabel} chart for each option. The same numbers are in the table below.`}
      />
    </Suspense>
  );
}

/** Interactive what-if board: drag a value and watch every option respond. Nothing is saved until you ask. */
export function PlaygroundPanel({
  decision,
  readOnly,
  goTo,
}: {
  decision: DecisionDto;
  readOnly: boolean;
  goTo: (s: Section) => void;
}) {
  const qc = useQueryClient();
  const variables = useVariables(decision.id);
  const base = useQuery({
    queryKey: [...decisionKey(decision.id), 'playground', 'base'],
    queryFn: ({ signal }) => playgroundApi.run(decision.id, { changes: [] }, signal),
    retry: false,
  });
  const dials = useMemo(() => dialsOf(base.data?.parameters ?? []), [base.data]);
  const [values, setValues] = useState<Record<string, number>>({});
  const valueOf = (d: Dial) => values[d.id] ?? d.base;
  const changes = useMemo(() => changesOf(dials, values), [dials, values]);
  const settled = useDebounced(changes, 180);
  const live = useQuery({
    queryKey: [...decisionKey(decision.id), 'playground', 'live', JSON.stringify(settled)],
    queryFn: ({ signal }) => playgroundApi.run(decision.id, { changes: settled }, signal),
    enabled: base.isSuccess && settled.length > 0,
    placeholderData: keepPreviousData,
    retry: false,
  });

  const baseBoard = useMemo(() => (base.data ? boardOf(base.data) : null), [base.data]);
  const shown: PlaygroundDto | undefined = changes.length === 0 ? base.data : (live.data ?? base.data);
  const board = useMemo(() => (shown ? boardOf(shown) : null), [shown]);

  // Announce (and celebrate) when the leader changes because of what the user did.
  const leader = board ? ranked(board)[0] : undefined;
  const leaderName = leader && leader.value !== null ? leader.name : null;
  const lastLeader = useRef<string | null>(null);
  const [flip, setFlip] = useState<string | null>(null);
  useEffect(() => {
    if (lastLeader.current !== null && leaderName !== null && leaderName !== lastLeader.current)
      setFlip(`🏆 ${leaderName} takes the lead (was ${lastLeader.current}).`);
    if (leaderName !== null) lastLeader.current = leaderName;
  }, [leaderName]);
  useEffect(() => {
    if (!flip) return;
    const t = setTimeout(() => setFlip(null), 6000);
    return () => clearTimeout(t);
  }, [flip]);

  const [name, setName] = useState('');
  const [saved, setSaved] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: async () => {
      const seen = new Set<string>();
      const items = [];
      for (const c of changes)
        for (const p of (base.data?.parameters ?? []).filter(
          (x) => x.field === c.field && (c.optionId === null || x.optionId === c.optionId),
        )) {
          const v = variables.data?.variables.find((x) => x.key === p.variableKey);
          if (!v) continue;
          const optionId = v.perOption ? p.optionId : null;
          const key = `${v.id}:${optionId ?? ''}`;
          if (seen.has(key)) continue;
          seen.add(key);
          items.push({
            variableId: v.id,
            optionId,
            status: 'ASSUMPTION' as const,
            value: c.value,
            sourceDescription: 'Playground what-if',
            notes: null,
            expectedVersion: null,
          });
        }
      if (items.length === 0) throw new Error('Those values can’t be saved as a scenario for this decision.');
      const { scenario } = await scenariosApi.create(decision.id, {
        name: name.trim(),
        description: 'Created in the Playground',
      });
      await inputsApi.putAssumptions(decision.id, items, scenario.id);
      await scenariosApi.simulate(decision.id, scenario.id);
      return scenario;
    },
    onSuccess: (s) => {
      setSaved(s.name);
      setName('');
      setValues({});
      void qc.invalidateQueries({ queryKey: decisionKey(decision.id) });
      void qc.invalidateQueries({ queryKey: ['decisions'] });
    },
  });

  if (base.isPending)
    return (
      <p role="status" className="p-4 text-ink-700">
        Warming up the playground…
      </p>
    );
  if (base.error || !base.data || !board || !baseBoard) {
    const notReady = (base.error as { code?: string } | null)?.code === 'NOT_READY';
    return (
      <Card>
        <h2 className="text-lg font-semibold">Playground</h2>
        <p className="mt-2 text-sm text-ink-700">
          {notReady || decision.category === 'CUSTOM'
            ? 'The playground needs the required assumptions first. Fill them in and come back to drag the values around.'
            : (base.error?.message ?? 'Couldn’t load the playground.')}
        </p>
        <div className="mt-3 flex gap-2">
          <Button onClick={() => goTo('inputs')}>Go to assumptions</Button>
          {!notReady && decision.category !== 'CUSTOM' && (
            <Button variant="secondary" onClick={() => void base.refetch()}>
              Try again
            </Button>
          )}
        </div>
      </Card>
    );
  }

  const currency = base.data.currency;
  const groups = [
    { title: 'Applies to every option', dials: dials.filter((d) => d.optionId === null) },
    ...decision.options
      .map((o) => ({ title: o.name, dials: dials.filter((d) => d.optionId === o.id) }))
      .filter((g) => g.dials.length > 0),
  ].filter((g) => g.dials.length > 0);
  const rows = ranked(board);

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl font-semibold">Playground</h2>
        <p className="mt-1 text-sm text-ink-700">
          Drag a value and watch every option respond. Nothing here is saved until you keep it as a scenario,
          and it is a what-if, not a forecast.
        </p>
      </div>

      <div role="status" aria-live="polite" className="min-h-6 text-sm font-medium text-brand-700">
        {flip}
      </div>

      <div className="grid gap-4 lg:grid-cols-[18rem_minmax(0,1fr)]">
        <aside aria-label="Values to play with" className="space-y-3 lg:sticky lg:top-0 lg:self-start">
          <div className="flex gap-2">
            <Button
              variant="secondary"
              onClick={() =>
                setValues(
                  Object.fromEntries(
                    dials.map((d) => {
                      const swing = d.kind === 'percent' ? 3 : d.base * 0.2;
                      const v = d.base + (Math.random() * 2 - 1) * swing;
                      const snapped = Math.round(v / d.step) * d.step;
                      return [d.id, Math.min(d.max, Math.max(d.min, Number(toValueText(snapped, d.step))))];
                    }),
                  ),
                )
              }
            >
              🎲 Shuffle
            </Button>
            <Button variant="secondary" disabled={changes.length === 0} onClick={() => setValues({})}>
              Reset all
            </Button>
          </div>
          {groups.map((g) => (
            <fieldset key={g.title} className="space-y-2">
              <legend className="mb-1 text-xs font-semibold uppercase tracking-wide text-ink-500">
                {g.title}
              </legend>
              {g.dials.map((d) => (
                <DialControl
                  key={d.id}
                  dial={d}
                  value={valueOf(d)}
                  currency={currency}
                  onChange={(n) => setValues((prev) => ({ ...prev, [d.id]: n }))}
                />
              ))}
            </fieldset>
          ))}
          {dials.length === 0 && (
            <p className="text-sm text-ink-700">
              No amounts or rates to play with yet. Add some assumptions first.
            </p>
          )}
        </aside>

        <div className="space-y-4">
          {live.error && <Alert tone="error">{live.error.message}</Alert>}
          <Scoreboard board={board} base={baseBoard} />
          <Card>
            <Chart board={board} base={baseBoard} changed={changes.length > 0} />
            <details className="mt-3 text-sm">
              <summary className="min-h-11 cursor-pointer font-medium text-brand-700">
                Show the numbers
              </summary>
              <table className="mt-2 w-full">
                <caption className="sr-only">{board.headline?.label} for each option</caption>
                <thead>
                  <tr className="text-left text-ink-500">
                    <th scope="col" className="py-1">
                      Option
                    </th>
                    <th scope="col" className="py-1 text-right">
                      Now
                    </th>
                    <th scope="col" className="py-1 text-right">
                      Saved
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((e) => (
                    <tr key={e.name} className="border-t border-line">
                      <th scope="row" className="py-1 text-left font-medium">
                        {e.name}
                      </th>
                      <td className="py-1 text-right tabular-nums">
                        {e.value === null ? '—' : fmtMoney(e.value, e.currency)}
                      </td>
                      <td className="py-1 text-right tabular-nums">
                        {(() => {
                          const b = baseBoard.entries.find((x) => x.name === e.name)?.value ?? null;
                          return b === null ? '—' : fmtMoney(b, e.currency);
                        })()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
          </Card>

          {!readOnly && (
            <Card>
              <h3 className="font-semibold">Keep this what-if</h3>
              {saved && (
                <div className="mt-2">
                  <Alert tone="success">
                    Saved “{saved}” as a scenario and calculated it.{' '}
                    <button type="button" className="font-medium underline" onClick={() => goTo('results')}>
                      See it in Results
                    </button>
                  </Alert>
                </div>
              )}
              {save.error && (
                <div className="mt-2">
                  <Alert tone="error">{save.error.message}</Alert>
                </div>
              )}
              <form
                className="mt-2 flex flex-wrap items-end gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  setSaved(null);
                  save.mutate();
                }}
              >
                <div className="min-w-48 flex-1">
                  <label htmlFor="pg-name" className="block text-sm font-medium">
                    Scenario name
                  </label>
                  <input
                    id="pg-name"
                    value={name}
                    maxLength={80}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="For example: Lower expenses"
                    className="mt-1 min-h-11 w-full rounded-lg border border-line bg-surface px-3"
                  />
                </div>
                <Button
                  type="submit"
                  loading={save.isPending}
                  disabled={changes.length === 0 || !name.trim()}
                >
                  Save as scenario
                </Button>
              </form>
              <p className="mt-2 text-xs text-ink-500">
                {changes.length === 0
                  ? 'Change at least one value to save it.'
                  : `Saves ${changes.length} changed value${changes.length === 1 ? '' : 's'} as a new scenario and calculates it, so it appears in Results.`}
              </p>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
