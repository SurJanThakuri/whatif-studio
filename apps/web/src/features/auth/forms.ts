import type { FieldValues, Path, UseFormSetError } from 'react-hook-form';
import { ApiError } from '@/lib/api';

/** Side effect: call from a mutation's onError. Maps server validation errors onto form fields; input is preserved. */
export function applyFieldErrors<T extends FieldValues>(error: unknown, setError: UseFormSetError<T>): void {
  if (!(error instanceof ApiError) || error.code !== 'VALIDATION_FAILED') return;
  for (const f of error.fields)
    if (f.path) setError(f.path as Path<T>, { type: 'server', message: f.message });
}

/** Pure: the form-level message to show in an alert (null when the error is fully shown on fields). */
export function generalMessage(error: unknown): string | null {
  if (!(error instanceof ApiError)) return 'Something went wrong. Please try again.';
  if (error.code === 'VALIDATION_FAILED' && error.fields.some((f) => f.path)) return null;
  return error.message;
}
