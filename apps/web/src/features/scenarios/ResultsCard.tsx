import type { SnapshotDto, StaleReason } from '@whatif/contracts';
import { Alert, Button, Card } from '@/components/ui';
import { ApiError } from '@/lib/api';
import { useCalculate, useResults } from './queries';

const REASON: Record<StaleReason, string> = {
  INPUTS_CHANGED: 'The inputs have changed since this was calculated.',
  INPUTS_INCOMPLETE: 'The inputs are incomplete now, so this can’t be recalculated until they are fixed.',
  MODEL_CHANGED: 'The calculation model has been updated since this was calculated.',
};

const humanize = (key: string) => {
  const spaced = key.replace(/([A-Z])/g, ' $1').toLowerCase();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
};

/** Headline numbers: the flat (non-nested) fields of the result, as text. */
function headline(s: SnapshotDto): Array<[string, string]> {
  const r = (s.result ?? {}) as Record<string, unknown>;
  return Object.entries(r)
    .filter(([, v]) => v === null || ['string', 'number', 'boolean'].includes(typeof v))
    .map(([k, v]) => {
      const unit = s.units[k];
      return [humanize(k), v === null ? 'Not applicable' : `${String(v)}${unit ? ` ${unit}` : ''}`];
    });
}

/** Calculate, with a plain statement of whether the shown result still matches the inputs. Never colour alone. */
export function ResultsCard({
  decisionId,
  scenarioId,
  canCalculate,
  readOnly,
}: {
  decisionId: string;
  scenarioId: string | null;
  canCalculate: boolean;
  readOnly: boolean;
}) {
  const results = useResults(decisionId, scenarioId);
  const calc = useCalculate(decisionId, scenarioId);
  const data = results.data;
  const error = calc.error
    ? calc.error instanceof ApiError
      ? calc.error.message
      : 'Something went wrong. Please try again.'
    : null;

  return (
    <Card>
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-lg font-semibold">Calculation</h2>
        {data && !data.latest && (
          <span className="rounded-full bg-canvas px-3 py-1 text-sm font-semibold">Not calculated yet</span>
        )}
        {data?.latest && !data.stale && (
          <span role="status" className="rounded-full bg-green-50 px-3 py-1 text-sm font-semibold text-ok">
            Up to date
          </span>
        )}
        {data?.latest && data.stale && (
          <span
            role="status"
            className="rounded-full bg-amber-50 px-3 py-1 text-sm font-semibold text-ink-900"
          >
            Out of date
          </span>
        )}
        <div className="ml-auto">
          {!readOnly && (
            <Button
              loading={calc.isPending}
              disabled={!canCalculate}
              onClick={() => calc.mutate()}
              aria-describedby={canCalculate ? undefined : 'calc-blocked'}
            >
              {data?.latest ? 'Recalculate' : 'Calculate'}
            </Button>
          )}
        </div>
      </div>
      {!canCalculate && !readOnly && (
        <p id="calc-blocked" className="mt-2 text-sm text-ink-700">
          Complete the required inputs above to calculate.
        </p>
      )}
      {error && (
        <div className="mt-3">
          <Alert tone="error">
            {error}
            {data?.latest ? ' Your previous result is still shown below.' : ''}
          </Alert>
        </div>
      )}
      {results.isPending && (
        <p role="status" className="mt-3 text-sm text-ink-700">
          Loading the latest result…
        </p>
      )}
      {results.error && <Alert tone="error">Couldn’t load the latest result.</Alert>}
      {data?.latest && (
        <div className="mt-3">
          {data.stale && data.staleReason && (
            <Alert tone="info">
              {REASON[data.staleReason]} The numbers below are from{' '}
              {new Date(data.latest.calculatedAt).toLocaleString()} and may no longer apply.
            </Alert>
          )}
          {!data.stale && (
            <p className="text-sm text-ink-700">
              Calculated {new Date(data.latest.calculatedAt).toLocaleString()}
              {data.scenarioName ? ` for “${data.scenarioName}”` : ' for the baseline'}.
            </p>
          )}
          <div className="mt-3 space-y-4">
            {data.latest.snapshots.map((s) => (
              <table key={s.id} className="w-full text-left text-sm">
                <caption className="pb-1 text-left font-semibold">
                  {s.optionName ?? 'All options'}
                  {data.stale ? ' (out of date)' : ''}
                </caption>
                <tbody>
                  {headline(s).map(([k, v]) => (
                    <tr key={k} className="border-t border-line">
                      <th scope="row" className="py-1 pr-3 font-normal text-ink-700">
                        {k}
                      </th>
                      <td className="py-1 font-medium">{v}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ))}
          </div>
        </div>
      )}
    </Card>
  );
}
