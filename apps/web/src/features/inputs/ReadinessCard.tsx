import type { ReadinessDto } from '@whatif/contracts';
import { Card } from '@/components/ui';

const label = (i: { label: string; optionName: string | null }) =>
  i.optionName ? `${i.label} — ${i.optionName}` : i.label;

/** Calculation readiness in words, never color alone. */
export function ReadinessCard({ readiness }: { readiness: ReadinessDto }) {
  const errors = readiness.issues.filter((i) => i.severity === 'error');
  const warnings = readiness.issues.filter((i) => i.severity === 'warning');
  const blockedUnknown = readiness.unknown.filter((u) => u.required);
  return (
    <Card>
      <div role="status" className="flex flex-wrap items-center gap-3">
        <span
          className={`rounded-full px-3 py-1 text-sm font-semibold ${readiness.ready ? 'bg-green-50 text-ok' : 'bg-amber-50 text-ink-900'}`}
        >
          {readiness.ready ? 'Ready for calculation' : 'Not ready for calculation yet'}
        </span>
        <span className="text-sm text-ink-700">
          {readiness.requiredProvided} of {readiness.requiredTotal} required inputs provided
        </span>
      </div>
      {readiness.requiredTotal > 0 && (
        <progress
          className="mt-3 h-2 w-full"
          max={readiness.requiredTotal}
          value={readiness.requiredProvided}
          aria-label="Required inputs provided"
        />
      )}
      {readiness.missing.length > 0 && (
        <div className="mt-4">
          <h3 className="text-sm font-semibold">Still needed</h3>
          <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-ink-700">
            {readiness.missing.slice(0, 8).map((m) => (
              <li key={`${m.variableId}-${m.optionId ?? ''}`}>{label(m)}</li>
            ))}
            {readiness.missing.length > 8 && <li>and {readiness.missing.length - 8} more</li>}
          </ul>
        </div>
      )}
      {blockedUnknown.length > 0 && (
        <div className="mt-4">
          <h3 className="text-sm font-semibold">Marked unknown (blocks calculation)</h3>
          <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-ink-700">
            {blockedUnknown.map((m) => (
              <li key={`${m.variableId}-${m.optionId ?? ''}`}>{label(m)}</li>
            ))}
          </ul>
        </div>
      )}
      {errors.length > 0 && (
        <div className="mt-4">
          <h3 className="text-sm font-semibold">Needs fixing</h3>
          <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-bad">
            {errors.map((i, n) => (
              <li key={`${i.code}-${n}`}>{i.message}</li>
            ))}
          </ul>
        </div>
      )}
      {warnings.length > 0 && (
        <div className="mt-4">
          <h3 className="text-sm font-semibold">Worth knowing</h3>
          <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-ink-700">
            {warnings.map((i, n) => (
              <li key={`${i.code}-${n}`}>{i.message}</li>
            ))}
          </ul>
        </div>
      )}
    </Card>
  );
}
