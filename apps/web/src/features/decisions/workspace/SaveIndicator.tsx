import { useSaveStatus } from '../queries';

const pill = 'inline-flex items-center gap-1.5 rounded-sm border px-2 py-0.5 text-[11px] font-semibold';

/** Only ever says "Saved" after the server confirmed the write. */
export function SaveIndicator() {
  const s = useSaveStatus();
  if (s.state === 'idle')
    return (
      <span
        className={`${pill} border-emerald-accent/20 bg-emerald-tint text-on-emerald-tint`}
        aria-live="polite"
      >
        <span className="size-1.5 rounded-full bg-emerald-accent" /> All changes saved
      </span>
    );
  if (s.state === 'saving')
    return (
      <span className={`${pill} border-amber-accent/20 bg-amber-tint text-on-amber-tint`} role="status">
        <span className="size-1.5 rounded-full bg-amber-accent" /> Saving…
      </span>
    );
  if (s.state === 'failed')
    return (
      <span className={`${pill} border-bad/30 bg-red-50 text-bad`} role="alert">
        Couldn’t save — your edits are still on screen
      </span>
    );
  return (
    <span className={`${pill} border-emerald-accent/20 bg-emerald-tint text-on-emerald-tint`} role="status">
      <span className="size-1.5 rounded-full bg-emerald-accent" /> ✓ Saved
    </span>
  );
}
