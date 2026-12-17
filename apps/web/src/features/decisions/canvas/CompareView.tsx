import type { DecisionDto } from '@whatif/contracts';
import { Icon, KindChip } from '@/components/Icon';
import { Button } from '@/components/ui';
import { ResultsPanel } from '../../results/ResultsPanel';
import { useCalculate } from '../../scenarios/queries';
import { exact } from './format';
import type { CanvasData } from './useCanvasData';

/** The active scenario's options side by side, then the charts, exports and sensitivity tools below. */
export function CompareView({
  decision,
  data,
  scenarioId,
}: {
  decision: DecisionDto;
  data: CanvasData;
  scenarioId: string | null;
}) {
  const calc = useCalculate(decision.id, scenarioId);
  const name = data.scenario?.name ?? 'Baseline';
  const ps = data.projections;
  const keys = [...new Map(ps.flatMap((p) => p.metrics).map((m) => [m.key, m])).values()];
  const cell = (p: (typeof ps)[number], key: string) => {
    const m = p.metrics.find((x) => x.key === key);
    if (!m) return '—';
    if (m.value === null) return m.whenNull ?? 'n/a';
    return m.kind === 'months' ? `Month ${m.value}` : exact(Number(m.value), p.currency);
  };
  return (
    <div className="space-y-4">
      <section className="rounded-lg border border-line bg-surface p-4 shadow-node">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <KindChip kind="scenario" label={`${name} scenario`} />
            <h2 className="mt-2 text-lg font-semibold">
              {data.scenario ? 'Stress-testing your options' : 'Your starting assumptions'}
            </h2>
            <p className="mt-1 max-w-2xl text-sm text-ink-700">
              {data.scenario?.description ||
                (data.scenario
                  ? `${data.scenario.overrideCount} value${data.scenario.overrideCount === 1 ? '' : 's'} changed from the baseline.`
                  : 'Every option calculated from the values you entered.')}
            </p>
          </div>
          <Button variant="secondary" loading={calc.isPending} onClick={() => calc.mutate()}>
            <Icon name="play" size={15} /> {data.results?.latest ? 'Recalculate' : 'Calculate'}
          </Button>
        </div>
        {data.results?.stale && (
          <p className="mt-2 text-sm text-warn">
            These numbers are out of date: inputs changed since they were calculated.
          </p>
        )}
        {calc.error && (
          <p role="alert" className="mt-2 text-sm text-bad">
            {calc.error.message}
          </p>
        )}
      </section>

      {ps.length > 0 && (
        <>
          <ul
            className="grid gap-3 md:grid-cols-2 xl:grid-cols-3"
            aria-label={`Options in the ${name} scenario`}
          >
            {ps.map((p) => (
              <li key={p.name} className="rounded-lg border border-line bg-surface p-4 shadow-node">
                <h3 className="text-sm font-semibold">{p.name}</h3>
                <p
                  className={`num mt-2 text-2xl font-semibold ${p.headline !== null && p.headline < 0 ? 'text-bad' : 'text-ink-900'}`}
                >
                  {p.headline === null
                    ? 'n/a'
                    : `${p.headline >= 0 ? '+' : ''}${exact(p.headline, p.currency)}`}
                </p>
                <p className="text-xs text-ink-500">{p.headlineLabel}</p>
                <dl className="mt-3 grid grid-cols-2 gap-2 border-t border-line pt-3 text-xs">
                  {p.metrics
                    .filter(
                      (m) =>
                        m.key === 'breakEvenMonth' ||
                        m.key === 'lowestCumulativeNetCashFlow' ||
                        m.key === 'netCashRequirement' ||
                        m.key === 'averageMonthlyCost',
                    )
                    .slice(0, 2)
                    .map((m) => (
                      <div key={m.key}>
                        <dt className="text-ink-500">{m.label}</dt>
                        <dd className="num font-medium">
                          {m.value === null
                            ? (m.whenNull ?? 'n/a')
                            : m.kind === 'months'
                              ? `Month ${m.value}`
                              : exact(Number(m.value), p.currency)}
                        </dd>
                      </div>
                    ))}
                </dl>
              </li>
            ))}
          </ul>

          <section className="overflow-x-auto rounded-lg border border-line bg-surface shadow-node">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line p-4">
              <div>
                <h2 className="text-base font-semibold">Trade-off comparison matrix</h2>
                <p className="text-xs text-ink-500">
                  Projections for the {name} scenario. They come from your assumptions and are not guaranteed
                  outcomes.
                </p>
              </div>
              <span className="rounded-sm bg-slate-tint px-2 py-1 text-[11px] font-semibold text-on-slate-tint">
                No automatic winner
              </span>
            </div>
            <table className="w-full min-w-[32rem] text-sm">
              <caption className="sr-only">
                Every calculated measure for each option in the {name} scenario
              </caption>
              <thead>
                <tr className="bg-surface-low text-left text-xs text-ink-700">
                  <th scope="col" className="p-3 font-semibold">
                    Measure
                  </th>
                  {ps.map((p) => (
                    <th key={p.name} scope="col" className="p-3 font-semibold">
                      {p.name}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {keys.map((k) => (
                  <tr key={k.key} className="border-t border-line">
                    <th scope="row" className="p-3 text-left font-medium text-ink-700">
                      {k.label}
                    </th>
                    {ps.map((p) => (
                      <td key={p.name} className="num p-3">
                        {cell(p, k.key)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </>
      )}

      <div>
        <h2 className="mb-2 text-base font-semibold">Charts, exports and sensitivity</h2>
        <ResultsPanel decision={decision} />
      </div>
    </div>
  );
}
