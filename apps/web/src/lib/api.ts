import type { ApiErrorBody, ApiFieldError } from '@whatif/contracts';

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
    readonly requestId?: string,
    readonly fields: ApiFieldError[] = [],
  ) {
    super(message);
  }
}

type Method = 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';

/** Thin typed fetch wrapper. The server is the source of truth; nothing is cached in localStorage. */
export async function apiRequest<T>(
  method: Method,
  path: string,
  body?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api/v1${path}`, {
      method,
      headers: {
        accept: 'application/json',
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      credentials: 'include',
      signal,
    });
  } catch {
    throw new ApiError('Cannot reach the server. Check your connection and try again.', 0, 'NETWORK');
  }
  if (res.status === 204) return undefined as T;
  const json: unknown = await res.json().catch(() => null);
  // The readiness endpoint returns a meaningful body even with 503 (database down).
  if (!res.ok && !isHealthBody(json)) {
    const err = (json as ApiErrorBody | null)?.error;
    throw new ApiError(
      err?.message ?? 'Something went wrong. Please try again.',
      res.status,
      err?.code ?? 'REQUEST_FAILED',
      err?.requestId,
      err?.fields,
    );
  }
  return json as T;
}

export const apiGet = <T>(path: string, signal?: AbortSignal) =>
  apiRequest<T>('GET', path, undefined, signal);

function isHealthBody(body: unknown): boolean {
  return typeof body === 'object' && body !== null && 'app' in body && 'database' in body;
}
