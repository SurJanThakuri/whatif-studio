import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import { RouterProvider } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createTestRouter } from './router';

function renderAt(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <RouterProvider router={createTestRouter([path])} />
    </QueryClientProvider>,
  );
}

const healthy = {
  status: 'ok',
  app: { status: 'up', version: '0.1.0', uptimeSeconds: 1 },
  database: { status: 'up' },
  timestamp: new Date().toISOString(),
};

afterEach(() => vi.unstubAllGlobals());

describe('app shell', () => {
  it('shows app and database status separately from the API', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify(healthy), { status: 200 })));
    renderAt('/');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/decision workspace/i);
    await waitFor(() => expect(screen.getAllByText('Running')).toHaveLength(2));
  });

  it('shows database unavailable on a 503 readiness body', async () => {
    const degraded = { ...healthy, status: 'degraded', database: { status: 'down' } };
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response(JSON.stringify(degraded), { status: 503 })),
    );
    renderAt('/');
    await waitFor(() => expect(screen.getByText('Unavailable')).toBeInTheDocument());
    expect(screen.getByText('Running')).toBeInTheDocument();
  });

  it('shows an honest error when the API is unreachable', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('network')));
    renderAt('/');
    await waitFor(() => expect(screen.getByText(/not reachable/i)).toBeInTheDocument());
  });

  it('renders a not-found screen for unknown routes', () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify(healthy))));
    renderAt('/nope');
    expect(screen.getByRole('heading', { name: /page not found/i })).toBeInTheDocument();
  });
});
