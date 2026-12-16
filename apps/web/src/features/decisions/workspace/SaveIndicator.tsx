import { useSaveStatus } from '../queries';

/** Only ever says "Saved" after the server confirmed the write. */
export function SaveIndicator() {
  const s = useSaveStatus();
  if (s.state === 'idle')
    return (
      <span className="text-sm text-ink-500" aria-live="polite">
        All changes saved
      </span>
    );
  if (s.state === 'saving')
    return (
      <span className="text-sm text-ink-700" role="status">
        Saving…
      </span>
    );
  if (s.state === 'failed')
    return (
      <span className="text-sm font-medium text-bad" role="alert">
        Couldn’t save — your edits are still on screen
      </span>
    );
  return (
    <span className="text-sm text-ok" role="status">
      ✓ Saved
    </span>
  );
}
