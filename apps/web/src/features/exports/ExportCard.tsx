import { useMutation, useQuery } from '@tanstack/react-query';
import type { EntitlementsDto, ExportDto, ExportKind } from '@whatif/contracts';
import { Alert, Button, Card } from '@/components/ui';
import { apiRequest } from '@/lib/api';

const KINDS: Array<{ kind: ExportKind; label: string; hint: string }> = [
  {
    kind: 'SUMMARY_PDF',
    label: 'Decision summary (PDF)',
    hint: 'Assumptions, results, warnings and limitations',
  },
  { kind: 'COMPARISON_CSV', label: 'Comparison (CSV)', hint: 'Latest result for each scenario and option' },
  { kind: 'ASSUMPTIONS_CSV', label: 'Assumptions (CSV)', hint: 'Every value with its status and source' },
  { kind: 'SNAPSHOTS_CSV', label: 'All calculations (CSV)', hint: 'Full saved results, with model versions' },
];

export const ENTITLEMENTS_KEY = ['entitlements'] as const;
export const useEntitlements = () =>
  useQuery({
    queryKey: ENTITLEMENTS_KEY,
    queryFn: ({ signal }) => apiRequest<EntitlementsDto>('GET', '/users/me/entitlements', undefined, signal),
    staleTime: 60_000,
  });

/** Exports are generated on the server for the signed-in owner and expire; nothing is stored in the browser. */
export function ExportCard({ decisionId }: { decisionId: string }) {
  const ent = useEntitlements();
  const make = useMutation({
    mutationFn: (kind: ExportKind) =>
      apiRequest<ExportDto>('POST', `/decisions/${decisionId}/exports`, { kind }),
  });
  const locked = ent.data && !ent.data.features.export;
  return (
    <Card className="space-y-3">
      <h3 className="text-base font-semibold">Export</h3>
      <p className="text-sm text-ink-700">
        Files include the model and engine version and the time they were made. They are projections from your
        own assumptions, not predictions, and download links expire.
      </p>
      {locked ? (
        <Alert tone="info">
          Exporting isn’t included in your current plan.
          {ent.data && !ent.data.paymentsEnabled ? ' Purchases are not available yet.' : ''}
        </Alert>
      ) : (
        <ul className="divide-y divide-line">
          {KINDS.map((k) => (
            <li key={k.kind} className="flex flex-wrap items-center gap-3 py-2">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">{k.label}</p>
                <p className="text-sm text-ink-500">{k.hint}</p>
              </div>
              <Button
                type="button"
                variant="secondary"
                loading={make.isPending && make.variables === k.kind}
                disabled={make.isPending}
                aria-label={`Create ${k.label}`}
                onClick={() => make.mutate(k.kind)}
              >
                Create
              </Button>
            </li>
          ))}
        </ul>
      )}
      {make.error && <Alert tone="error">{make.error.message}</Alert>}
      {make.data && (
        <Alert tone="success">
          <a className="font-semibold underline" href={make.data.downloadPath} download={make.data.filename}>
            Download {make.data.filename}
          </a>{' '}
          — available until {new Date(make.data.expiresAt).toLocaleString()}.
        </Alert>
      )}
    </Card>
  );
}
