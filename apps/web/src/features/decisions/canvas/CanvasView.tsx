import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { DecisionDto } from '@whatif/contracts';
import { Icon, KIND, KindChip, type Kind } from '@/components/Icon';
import { formatDate } from '@/lib/format';
import { CATEGORY_LABEL, STATUS_LABEL } from '../labels';
import {
  layoutOf,
  MAX_ACTION_ROWS,
  MAX_FACTOR_ROWS,
  MAX_SCENARIO_ROWS,
  MAX_VARIABLE_ROWS,
  type Rect,
} from './layout';
import { compactMoney, STATUS_STYLE } from './format';
import type { CanvasData } from './useCanvasData';

export type NodeId = string;

/** A focusable node: the whole card is one real button laid over its (read-only) content. */
export function NodeCard({
  id,
  kind,
  title,
  rect,
  selected,
  onSelect,
  strong,
  children,
}: {
  id: NodeId;
  kind: Kind;
  title: string;
  rect?: Rect;
  selected: boolean;
  onSelect: (id: NodeId) => void;
  strong?: boolean;
  children: ReactNode;
}) {
  return (
    <article
      aria-label={title}
      style={rect ? { left: rect.x, top: rect.y, width: rect.w, height: rect.h } : undefined}
      className={`${rect ? 'absolute' : 'relative'} overflow-hidden border bg-surface p-4 shadow-node transition-colors duration-100 ease-out ${
        strong ? 'rounded-[16px]' : 'rounded-xl'
      } ${selected ? 'border-brand-700 shadow-selected' : `border-line ${KIND[kind].ring}`}`}
    >
      <button
        type="button"
        aria-pressed={selected}
        aria-label={`Inspect: ${title}`}
        onClick={() => onSelect(id)}
        className="absolute inset-0 z-10 cursor-pointer rounded-[inherit] focus-visible:outline-offset-[-2px]"
      />
      {children}
    </article>
  );
}

const Dots = ({ n }: { n: number }) => (
  <span className="flex gap-0.5" aria-hidden="true">
    {[1, 2, 3].map((i) => (
      <span key={i} className={`size-2 rounded-full ${i <= n ? 'bg-teal-accent' : 'bg-line'}`} />
    ))}
  </span>
);
const importance = (w: number | null) => (w === null ? 0 : w >= 8 ? 3 : w >= 5 ? 2 : 1);

export function CanvasView({
  decision,
  data,
  scenarioId,
  selected,
  onSelect,
}: {
  decision: DecisionDto;
  data: CanvasData;
  scenarioId: string | null;
  selected: NodeId | null;
  onSelect: (id: NodeId | null) => void;
}) {
  const projections = data.projections;
  const actionRows = Math.min(data.actions.length, MAX_ACTION_ROWS);
  const layout = useMemo(
    () =>
      layoutOf({
        options: decision.options.length,
        factors: decision.factors.length,
        variableRows: data.rows.length,
        scenarios: 1 + data.activeScenarios.length,
        projections: Math.max(projections.length, decision.options.length),
        actionRows,
      }),
    [
      decision.options.length,
      decision.factors.length,
      data.rows.length,
      data.activeScenarios.length,
      projections.length,
      actionRows,
    ],
  );

  // Zoom: starts "fitted" to the available width and follows resizes until the user zooms themselves.
  const box = useRef<HTMLDivElement>(null);
  const [fit, setFit] = useState(1);
  const [zoom, setZoom] = useState<number | null>(null);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const measure = () => setFit(Math.min(1, Math.max(0.5, (el.clientWidth - 32) / layout.width)));
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [layout.width]);
  const scale = zoom ?? fit;
  useEffect(() => setZoom(null), [layout.width]);

  const locale = 'en';
  const proj = (i: number) => projections[i];
  const currency = data.currency;
  const ranked = [...projections].sort((a, b) => {
    const d = a.higherIsBetter ? -1 : 1;
    return a.headline === null ? 1 : b.headline === null ? -1 : (a.headline - b.headline) * d;
  });

  return (
    <div className="canvas-dots relative flex min-h-0 flex-1 flex-col">
      <div className="absolute left-3 top-3 z-20 flex items-center gap-1 rounded-xl border border-line bg-surface px-2 py-1 shadow-node">
        <button
          type="button"
          onClick={() => setZoom(Math.max(0.5, scale - 0.1))}
          aria-label="Zoom out"
          className="flex size-8 items-center justify-center rounded-lg text-ink-700 hover:bg-surface-low"
        >
          <Icon name="minus" size={16} />
        </button>
        <span className="num w-12 text-center text-xs text-ink-700" aria-live="polite">
          {Math.round(scale * 100)}%
        </span>
        <button
          type="button"
          onClick={() => setZoom(Math.min(1.2, scale + 0.1))}
          aria-label="Zoom in"
          className="flex size-8 items-center justify-center rounded-lg text-ink-700 hover:bg-surface-low"
        >
          <Icon name="plus" size={16} />
        </button>
        <button
          type="button"
          onClick={() => setZoom(null)}
          className="flex h-8 items-center gap-1 rounded-lg px-2 text-xs font-medium text-ink-700 hover:bg-surface-low"
        >
          <Icon name="fit" size={15} /> Fit
        </button>
      </div>
      <div
        className="absolute right-3 top-3 z-20 flex items-center gap-2 rounded-xl border border-line bg-surface px-3 py-1.5 text-xs font-medium shadow-node"
        role="status"
      >
        <span
          className={`size-2 rounded-full ${data.results?.latest ? (data.results.stale ? 'bg-amber-accent' : 'bg-emerald-accent') : 'bg-ink-500'}`}
        />
        {data.results?.latest
          ? data.results.stale
            ? 'Out of date · recalculate in Comparisons'
            : `Calculation complete · ${data.scenario?.name ?? 'Baseline'}`
          : 'Not calculated yet'}
      </div>

      <div
        ref={box}
        className="min-h-0 flex-1 overflow-auto pt-14"
        onClick={(e) => e.target === e.currentTarget && onSelect(null)}
      >
        <div style={{ width: layout.width * scale, height: layout.height * scale }} className="mx-auto">
          <div
            className="relative origin-top-left"
            style={{ width: layout.width, height: layout.height, transform: `scale(${scale})` }}
          >
            <svg
              width={layout.width}
              height={layout.height}
              className="pointer-events-none absolute inset-0"
              aria-hidden="true"
            >
              {layout.edges.map((d, i) => (
                <path key={i} d={d} fill="none" stroke="#94a3b8" strokeWidth={1.5} />
              ))}
            </svg>

            <NodeCard
              id="root"
              kind="root"
              title={`Decision: ${decision.title}`}
              rect={layout.root}
              selected={selected === 'root'}
              onSelect={onSelect}
              strong
            >
              <KindChip kind="root" label="Decision root" />
              <h2 className="mt-3 line-clamp-2 text-base font-semibold">{decision.title}</h2>
              <p className="mt-1 line-clamp-3 text-xs text-ink-700">
                {decision.description || 'No description yet.'}
              </p>
              <dl className="mt-3 grid grid-cols-2 gap-2 border-t border-line pt-3 text-xs">
                <div>
                  <dt className="text-ink-500">Category</dt>
                  <dd className="font-medium">{CATEGORY_LABEL[decision.category]}</dd>
                </div>
                <div>
                  <dt className="text-ink-500">Deadline</dt>
                  <dd className="font-medium">
                    {decision.targetDecisionDate
                      ? formatDate(decision.targetDecisionDate, locale)
                      : 'Not set'}
                  </dd>
                </div>
              </dl>
              <p className="mt-3 inline-flex items-center gap-1.5 rounded-sm bg-sky-tint px-2 py-0.5 text-[11px] font-semibold text-on-sky-tint">
                <span className="size-1.5 rounded-full bg-sky-accent" /> Status:{' '}
                {STATUS_LABEL[decision.status]}
              </p>
            </NodeCard>

            <NodeCard
              id="factors"
              kind="factor"
              title="Factors and criteria"
              rect={layout.factors}
              selected={selected === 'factors'}
              onSelect={onSelect}
            >
              <div className="flex items-center justify-between">
                <KindChip kind="factor" label="Factors & criteria" />
                <span className="text-[11px] text-ink-500">{decision.factors.length} criteria</span>
              </div>
              <ul className="mt-2 space-y-1">
                {decision.factors.slice(0, MAX_FACTOR_ROWS).map((f) => (
                  <li key={f.id} className="flex items-center justify-between gap-2 text-xs">
                    <span className="truncate">{f.name}</span>
                    <Dots n={importance(f.weight)} />
                  </li>
                ))}
                {decision.factors.length === 0 && <li className="text-xs text-ink-500">No criteria yet.</li>}
                {decision.factors.length > MAX_FACTOR_ROWS && (
                  <li className="text-xs text-ink-500">+{decision.factors.length - MAX_FACTOR_ROWS} more</li>
                )}
              </ul>
            </NodeCard>

            {decision.options.map((o, i) => (
              <NodeCard
                key={o.id}
                id={`option:${o.id}`}
                kind="option"
                title={`Option: ${o.name}`}
                rect={layout.options[i]}
                selected={selected === `option:${o.id}`}
                onSelect={onSelect}
              >
                <div className="flex items-center justify-between">
                  <KindChip kind="option" label={`Option ${String.fromCharCode(65 + i)}`} />
                </div>
                <h3 className="mt-2 line-clamp-2 text-sm font-semibold">{o.name}</h3>
                <p className="mt-1 line-clamp-2 text-xs text-ink-700">{o.description || 'No description.'}</p>
              </NodeCard>
            ))}

            <NodeCard
              id="variables"
              kind="variable"
              title="Variables and assumptions"
              rect={layout.variables}
              selected={selected === 'variables'}
              onSelect={onSelect}
            >
              <div className="flex items-center justify-between">
                <KindChip kind="variable" label="Variables & assumptions" />
                <span className="text-[11px] text-ink-500">{data.rows.length} inputs</span>
              </div>
              <ul className="mt-2 space-y-1.5">
                {data.rows.slice(0, MAX_VARIABLE_ROWS).map(({ variable, assumption, overridden }) => {
                  const st = variable.perOption ? null : STATUS_STYLE[assumption?.status ?? 'NONE'];
                  return (
                    <li key={variable.id} className="flex items-center justify-between gap-2 text-xs">
                      <span className="truncate">
                        {variable.label}
                        {overridden && <span className="text-violet-accent"> ●</span>}
                      </span>
                      {st ? (
                        <span
                          className={`shrink-0 rounded-sm px-1.5 py-px text-[10px] font-semibold ${st.chip}`}
                        >
                          {st.label}
                        </span>
                      ) : (
                        <span className="shrink-0 text-[10px] text-ink-500">per option</span>
                      )}
                    </li>
                  );
                })}
                {data.rows.length > MAX_VARIABLE_ROWS && (
                  <li className="text-xs text-ink-500">+{data.rows.length - MAX_VARIABLE_ROWS} more</li>
                )}
              </ul>
            </NodeCard>

            <NodeCard
              id="scenarios"
              kind="scenario"
              title="Scenario assumptions"
              rect={layout.scenarios}
              selected={selected === 'scenarios'}
              onSelect={onSelect}
              strong
            >
              <KindChip kind="scenario" label="Scenario assumptions" />
              <p className="mt-1 text-[11px] text-ink-500">
                Assumption sets applied to options, not separate choices.
              </p>
              <ul className="mt-2 space-y-1.5">
                {[
                  { id: null as string | null, name: 'Baseline', note: 'Your starting values' },
                  ...data.activeScenarios.map((s) => ({
                    id: s.id as string | null,
                    name: s.name,
                    note: `${s.overrideCount} changed value${s.overrideCount === 1 ? '' : 's'}`,
                  })),
                ]
                  .slice(0, MAX_SCENARIO_ROWS)
                  .map((s) => (
                    <li
                      key={s.id ?? 'base'}
                      className={`flex items-center justify-between rounded-lg bg-surface px-2 py-1.5 text-xs ${s.id === scenarioId ? 'border-2 border-violet-accent' : 'border border-line'}`}
                    >
                      <span>
                        <span className="block font-medium">{s.name}</span>
                        <span className="text-[11px] text-ink-500">{s.note}</span>
                      </span>
                      <span
                        className={`text-[11px] font-semibold ${s.id === scenarioId ? 'text-violet-accent' : 'text-ink-500'}`}
                      >
                        {s.id === scenarioId ? 'Active' : 'Inactive'}
                      </span>
                    </li>
                  ))}
              </ul>
            </NodeCard>

            {layout.projections.map((r, i) => {
              const p = proj(i);
              const name = p?.name ?? decision.options[i]?.name ?? 'Result';
              return (
                <NodeCard
                  key={`p${i}`}
                  id={`projection:${i}`}
                  kind="projection"
                  title={`Projection: ${name}`}
                  rect={r}
                  selected={selected === `projection:${i}`}
                  onSelect={onSelect}
                >
                  <p className="truncate text-xs font-semibold text-ink-700">{name}</p>
                  {p && p.headline !== null ? (
                    <>
                      <p
                        className={`num mt-1 text-xl font-semibold ${p.headline >= 0 ? 'text-emerald-accent' : 'text-bad'}`}
                      >
                        {p.headline >= 0 ? '+' : ''}
                        {compactMoney(p.headline, p.currency ?? currency)}
                      </p>
                      <p className="text-[11px] text-ink-500">{p.headlineLabel}</p>
                      {p.breakEven !== undefined && (
                        <p className="num mt-1 text-[11px] text-ink-700">
                          Break-even: {p.breakEven === null ? 'not in range' : `month ${p.breakEven}`}
                        </p>
                      )}
                    </>
                  ) : (
                    <p className="mt-2 text-xs text-ink-500">
                      {data.results?.latest ? 'Not available' : 'Not calculated yet'}
                    </p>
                  )}
                </NodeCard>
              );
            })}

            <NodeCard
              id="comparison"
              kind="compare"
              title="Trade-off comparison"
              rect={layout.comparison}
              selected={selected === 'comparison'}
              onSelect={onSelect}
            >
              <KindChip kind="compare" label="Trade-off comparison" />
              <ul className="mt-2 space-y-1">
                {ranked.map((p) => (
                  <li key={p.name} className="flex justify-between gap-2 text-xs">
                    <span className="truncate">{p.name}</span>
                    <span className="num shrink-0 text-ink-700">
                      {p.headline === null ? '—' : compactMoney(p.headline, p.currency ?? currency)}
                    </span>
                  </li>
                ))}
                {ranked.length === 0 && <li className="text-xs text-ink-500">Calculate to compare.</li>}
              </ul>
              <p className="mt-2 text-[11px] text-ink-500">
                No automatic winner: weigh the numbers against your own priorities.
              </p>
            </NodeCard>

            <NodeCard
              id="action"
              kind="outcome"
              title="Decision and action plan"
              rect={layout.action}
              selected={selected === 'action'}
              onSelect={onSelect}
            >
              <KindChip kind="outcome" label="Decision & action plan" />
              <dl className="mt-2 space-y-0.5 text-xs">
                <div className="flex justify-between gap-2">
                  <dt className="text-ink-500">Chosen option</dt>
                  <dd className="truncate font-medium">{data.outcome?.selectedOptionName ?? 'Exploring'}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-ink-500">Confidence</dt>
                  <dd className="font-medium">
                    {data.outcome?.confidence ? `${data.outcome.confidence} of 5 (self-rated)` : 'Not set'}
                  </dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt className="text-ink-500">Review date</dt>
                  <dd className="font-medium">
                    {(data.outcome?.reviewAt ?? decision.reviewAt)
                      ? formatDate((data.outcome?.reviewAt ?? decision.reviewAt)!, locale)
                      : 'Not set'}
                  </dd>
                </div>
              </dl>
              <ul className="mt-2 space-y-1">
                {data.actions.slice(0, MAX_ACTION_ROWS).map((a) => (
                  <li key={a.id} className="flex items-center gap-1.5 text-xs">
                    <span
                      aria-hidden="true"
                      className={`flex size-3.5 items-center justify-center rounded-sm border text-[9px] ${a.status === 'DONE' ? 'border-emerald-accent bg-emerald-accent text-white' : 'border-ink-500'}`}
                    >
                      {a.status === 'DONE' ? '✓' : ''}
                    </span>
                    <span className={`truncate ${a.status === 'DONE' ? 'text-ink-500 line-through' : ''}`}>
                      {a.title}
                    </span>
                  </li>
                ))}
                {data.actions.length === 0 && <li className="text-xs text-ink-500">No next steps yet.</li>}
              </ul>
            </NodeCard>
          </div>
        </div>
      </div>
    </div>
  );
}
