import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import { RouterProvider } from 'react-router-dom';
import { vi } from 'vitest';
import { createTestRouter } from '@/app/router';

export const user = {
  id: '11111111-1111-4111-8111-111111111111',
  email: 'sam@example.test',
  displayName: 'Sam',
  locale: 'en',
  timezone: 'UTC',
  preferredCurrency: null,
  emailVerified: false,
  aiAssistanceEnabled: false,
  onboardingCompleted: true,
  createdAt: new Date().toISOString(),
};

export interface Call {
  method: string;
  path: string;
  body: unknown;
}
type Handler = (call: Call) => { status?: number; body?: unknown };

/** Route-table fetch fake. Unhandled requests fail the test loudly. */
export function mockApi(handlers: Record<string, Handler>) {
  const calls: Call[] = [];
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET';
      const path = String(url).replace('/api/v1', '');
      const call: Call = { method, path, body: init?.body ? JSON.parse(String(init.body)) : undefined };
      // The playground tab loads by default; it is only recorded when a test deliberately handles it.
      const playgroundDefault =
        !handlers[`${method} ${path}`] && /^\/decisions\/[^/]+\/playground$/.test(path);
      if (!playgroundDefault) calls.push(call);
      const handler =
        handlers[`${method} ${path}`] ??
        // defaults: beta plan with everything on, and the optional AI helper off, unless a test says otherwise
        (method === 'GET' && path === '/users/me/entitlements'
          ? (): { status?: number; body?: unknown } => ({
              body: {
                plan: 'beta',
                features: { export: true, sensitivity: true },
                limits: { activeDecisions: null, scenariosPerDecision: null },
                usage: { activeDecisions: 0 },
                decisionPasses: [],
                paymentsEnabled: false,
              },
            })
          : undefined) ??
        (method === 'GET' && path === '/ai/status'
          ? (): { status?: number; body?: unknown } => ({
              body: { enabled: false, consented: false, remainingToday: null },
            })
          : undefined);
      if (playgroundDefault)
        return new Response(
          JSON.stringify({ error: { code: 'NOT_READY', message: 'Not ready.', requestId: 'r' } }),
          { status: 409 },
        );
      if (!handler) throw new Error(`Unhandled request: ${method} ${path}`);
      const { status = 200, body } = handler(call);
      return new Response(status === 204 ? null : JSON.stringify(body ?? {}), { status });
    }),
  );
  return calls;
}

export const signedOut = {
  status: 401,
  body: { error: { code: 'UNAUTHENTICATED', message: 'Please sign in.', requestId: 'r' } },
};

export function renderAt(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <RouterProvider router={createTestRouter([path])} />
    </QueryClientProvider>,
  );
}

/** Switches decision section on any layout: on a phone the navigator lives in a drawer behind the menu button. */
export async function openSection(name: string) {
  const { screen: s } = await import('@testing-library/react');
  const { default: ue } = await import('@testing-library/user-event');
  await s.findByRole('heading', { level: 1 });
  const phone = s.queryByRole('button', { name: 'Open navigation' });
  if (phone) await ue.click(phone);
  await ue.click(await s.findByRole('tab', { name }));
}
