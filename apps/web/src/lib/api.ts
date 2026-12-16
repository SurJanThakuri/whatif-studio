import type { ApiErrorBody } from '@whatif/contracts';

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
    readonly requestId?: string,
  ) {
    super(message);
  }
}

/** Thin typed fetch wrapper. Server is the source of truth; nothing is cached in localStorage. */
export async function apiGet<T>(path: string, signal?: AbortSignal): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api/v1${path}`, {
      headers: { accept: 'application/json' },
      credentials: 'include',
      signal,
    });
  } catch {
    throw new ApiError('Cannot reach the server.', 0, 'NETWORK');
  }
  const body: unknown = await res.json().catch(() => null);
  if (!res.ok && !isHealthBody(body)) {
    const err = (body as ApiErrorBody | null)?.error;
    throw new ApiError(
      err?.message ?? 'Request failed.',
      res.status,
      err?.code ?? 'REQUEST_FAILED',
      err?.requestId,
    );
  }
  return body as T;
}

// The readiness endpoint returns a meaningful body even with 503 (database down).
function isHealthBody(body: unknown): boolean {
  return typeof body === 'object' && body !== null && 'app' in body && 'database' in body;
}
