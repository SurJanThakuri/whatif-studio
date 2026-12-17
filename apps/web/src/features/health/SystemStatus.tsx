import { useHealth } from './useHealth';

function Row({ label, state }: { label: string; state: 'up' | 'down' | 'checking' }) {
  const text = { up: 'Running', down: 'Unavailable', checking: 'Checking…' }[state];
  const tone = { up: 'bg-ok', down: 'bg-bad', checking: 'bg-ink-500' }[state];
  return (
    <li className="flex items-center justify-between gap-4 py-2">
      <span className="text-ink-700">{label}</span>
      <span className="flex items-center gap-2 text-sm font-medium">
        <span aria-hidden className={`size-2 rounded-full ${tone}`} />
        {text}
      </span>
    </li>
  );
}

export function SystemStatus() {
  const { data, isPending, isError, refetch, isFetching } = useHealth();
  const app = isPending ? 'checking' : isError ? 'down' : data.app.status;
  const db = isPending ? 'checking' : isError ? 'down' : data.database.status;
  return (
    <section aria-labelledby="system-status" className="rounded-card border border-line bg-surface p-5">
      <div className="flex items-center justify-between">
        <h2 id="system-status" className="text-sm font-semibold text-ink-900">
          System status
        </h2>
        <button
          type="button"
          onClick={() => void refetch()}
          disabled={isFetching}
          className="min-h-11 rounded-lg px-3 text-sm font-medium text-brand-700 hover:bg-brand-50 disabled:opacity-50"
        >
          {isFetching ? 'Checking…' : 'Recheck'}
        </button>
      </div>
      <div role="status" aria-live="polite">
        <ul className="mt-2 divide-y divide-line">
          <Row label="API" state={app} />
          <Row label="Database" state={db} />
        </ul>
      </div>
      {isError && (
        <p className="mt-3 text-sm text-bad">
          The API is not reachable. Start it with <code>yarn dev</code>.
        </p>
      )}
    </section>
  );
}
