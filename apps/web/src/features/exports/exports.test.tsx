import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mockApi } from '@/test/render';
import { ExportCard } from './ExportCard';

afterEach(() => vi.unstubAllGlobals());
const wrap = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ExportCard decisionId="d1" />
    </QueryClientProvider>,
  );

describe('ExportCard', () => {
  it('creates an export on the server and offers an authenticated, expiring download', async () => {
    const calls = mockApi({
      'POST /decisions/d1/exports': () => ({
        status: 201,
        body: {
          id: 'e1',
          decisionId: 'd1',
          kind: 'SUMMARY_PDF',
          filename: 'whatif-x-summary-2030-01-01.pdf',
          contentType: 'application/pdf',
          sizeBytes: 100,
          createdAt: new Date().toISOString(),
          expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
          downloadPath: '/api/v1/exports/e1',
        },
      }),
    });
    wrap();
    await userEvent.click(await screen.findByRole('button', { name: /create decision summary \(pdf\)/i }));
    const link = await screen.findByRole('link', { name: /download whatif-x-summary/i });
    expect(link).toHaveAttribute('href', '/api/v1/exports/e1');
    expect(calls.find((c) => c.method === 'POST')?.body).toEqual({ kind: 'SUMMARY_PDF' });
  });

  it('explains a plan limit instead of offering buttons, and says purchases are unavailable', async () => {
    mockApi({
      'GET /users/me/entitlements': () => ({
        body: {
          plan: 'free',
          features: { export: false, sensitivity: false },
          limits: { activeDecisions: 1, scenariosPerDecision: 2 },
          usage: { activeDecisions: 1 },
          decisionPasses: [],
          paymentsEnabled: false,
        },
      }),
    });
    wrap();
    expect(await screen.findByText(/exporting isn’t included in your current plan/i)).toBeInTheDocument();
    expect(screen.getByText(/purchases are not available yet/i)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /create/i })).not.toBeInTheDocument();
  });

  it('shows the server message when creation fails', async () => {
    mockApi({
      'POST /decisions/d1/exports': () => ({
        status: 429,
        body: {
          error: {
            code: 'RATE_LIMITED',
            message: 'Too many exports. Try again in a little while.',
            requestId: 'r',
          },
        },
      }),
    });
    wrap();
    await userEvent.click(await screen.findByRole('button', { name: /create comparison/i }));
    expect(await screen.findByText(/too many exports/i)).toBeInTheDocument();
  });
});
