import type { SnapshotDto } from '@whatif/contracts';
import { ASSUMPTION_STATUS_LABEL } from '../decisions/labels';
import { Card } from '@/components/ui';

/** Formulas and the source of every input, exactly as recorded when the calculation ran. */
export function ProvenanceCard({ snapshots }: { snapshots: SnapshotDto[] }) {
  if (snapshots.length === 0) return null;
  return (
    <Card>
      <details>
        <summary className="min-h-11 cursor-pointer py-2 text-sm font-semibold">
          Inputs and where they came from
        </summary>
        <div className="space-y-5 text-sm">
          {snapshots.map((s) => {
            const input = (s.input ?? {}) as Record<string, unknown>;
            return (
              <div key={s.id}>
                <h4 className="font-semibold">{s.optionName ?? 'All options'}</h4>
                {s.provenance.length === 0 ? (
                  <p className="text-ink-700">This calculation was made before sources were recorded.</p>
                ) : (
                  <div className="overflow-auto">
                    <table className="w-full text-left">
                      <caption className="sr-only">
                        Inputs used for {s.optionName ?? 'this calculation'}
                      </caption>
                      <thead>
                        <tr>
                          {['Input', 'Value used', 'How sure', 'Source', 'Notes'].map((h) => (
                            <th key={h} scope="col" className="px-2 py-1 font-semibold">
                              {h}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {s.provenance.map((p) => (
                          <tr key={p.field} className="border-t border-line align-top">
                            <th scope="row" className="px-2 py-1 font-normal">
                              {p.variableLabel}
                              {p.fromScenario && (
                                <span className="block text-xs text-ink-500">changed in the scenario</span>
                              )}
                            </th>
                            <td className="px-2 py-1">{String(input[p.field] ?? '')}</td>
                            <td className="px-2 py-1">{ASSUMPTION_STATUS_LABEL[p.status]}</td>
                            <td className="px-2 py-1">{p.sourceDescription ?? '—'}</td>
                            <td className="px-2 py-1">{p.notes ?? '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </details>
    </Card>
  );
}
