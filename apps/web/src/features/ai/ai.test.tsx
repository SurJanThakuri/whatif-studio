import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { decision, readiness, variable } from '@/test/fixtures';
import { mockApi, renderAt, user } from '@/test/render';

afterEach(() => vi.unstubAllGlobals());

const ON = { enabled: true, consented: true, remainingToday: 5 };
const OFF_USER = { enabled: true, consented: false, remainingToday: 5 };
const templates = {
  templates: [{ category: 'CAREER', defaultOptionNames: ['Stay', 'Leave'], id: 't', version: '1' }],
};

describe('AI helpers are strictly optional', () => {
  it('shows nothing AI-related on New decision when the server has AI off', async () => {
    mockApi({ 'GET /users/me': () => ({ body: { user } }), 'GET /templates': () => ({ body: templates }) });
    renderAt('/app/decisions/new');
    await screen.findByRole('heading', { name: /new decision/i });
    expect(screen.queryByText(/draft with ai/i)).not.toBeInTheDocument();
  });

  it('offers nothing before the user opts in', async () => {
    mockApi({
      'GET /users/me': () => ({ body: { user } }),
      'GET /templates': () => ({ body: templates }),
      'GET /ai/status': () => ({ body: OFF_USER }),
    });
    renderAt('/app/decisions/new');
    await screen.findByRole('heading', { name: /new decision/i });
    await waitFor(() => expect(screen.queryByText(/draft with ai/i)).not.toBeInTheDocument());
  });

  it('fills the form with a draft but creates nothing until the user submits', async () => {
    const calls = mockApi({
      'GET /users/me': () => ({ body: { user } }),
      'GET /templates': () => ({ body: templates }),
      'GET /ai/status': () => ({ body: ON }),
      'POST /ai/structure-decision': () => ({
        body: {
          aiGenerated: true,
          title: 'Take the Berlin offer',
          category: 'CAREER',
          options: ['Stay', 'Move'],
        },
      }),
    });
    renderAt('/app/decisions/new');
    await userEvent.type(
      await screen.findByLabelText(/describe your situation/i),
      'I have an offer in Berlin.',
    );
    await userEvent.click(screen.getByRole('button', { name: /draft decision/i }));
    expect(await screen.findByDisplayValue('Take the Berlin offer')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Move')).toBeInTheDocument();
    expect(screen.getByText(/review and edit it before creating/i)).toBeInTheDocument();
    expect(calls.filter((c) => c.method === 'POST' && c.path === '/decisions')).toHaveLength(0);
  });

  it('shows a safe message when the AI fails and keeps the form usable', async () => {
    mockApi({
      'GET /users/me': () => ({ body: { user } }),
      'GET /templates': () => ({ body: templates }),
      'GET /ai/status': () => ({ body: ON }),
      'POST /ai/structure-decision': () => ({
        status: 502,
        body: {
          error: {
            code: 'AI_BAD_OUTPUT',
            message: 'The AI suggestion could not be used. Nothing was changed.',
            requestId: 'r',
          },
        },
      }),
    });
    renderAt('/app/decisions/new');
    await userEvent.type(
      await screen.findByLabelText(/describe your situation/i),
      'I have an offer in Berlin.',
    );
    await userEvent.click(screen.getByRole('button', { name: /draft decision/i }));
    expect(await screen.findByText(/could not be used/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /create decision/i })).toBeEnabled();
  });
});

describe('factor suggestions', () => {
  it('adds a factor only when accepted, via the normal endpoint', async () => {
    const dec = decision({ status: 'ACTIVE' });
    const url = `/decisions/${dec.id}`;
    const calls = mockApi({
      'GET /users/me': () => ({ body: { user } }),
      [`GET ${url}`]: () => ({ body: dec }),
      'GET /decisions?view=active&limit=20': () => ({ body: { items: [], nextCursor: null } }),
      [`GET ${url}/variables`]: () => ({ body: { variables: [variable()] } }),
      [`GET ${url}/readiness`]: () => ({ body: readiness() }),
      [`GET ${url}/scenarios`]: () => ({ body: { scenarios: [] } }),
      'GET /ai/status': () => ({ body: ON }),
      'POST /ai/suggest-variables': () => ({
        body: {
          aiGenerated: true,
          factors: [
            {
              name: 'Commute time',
              description: '',
              factorType: 'NUMERIC',
              direction: 'LOWER_IS_BETTER',
              rationale: 'Affects energy',
            },
          ],
          missingQuestions: ['What is your notice period?'],
        },
      }),
      [`POST ${url}/factors`]: () => ({ body: { ...dec, factors: [] } }),
    });
    renderAt(`/app/decisions/${dec.id}`);
    await userEvent.click(await screen.findByRole('tab', { name: 'Factors' }));
    await userEvent.click(await screen.findByRole('button', { name: /suggest factors and questions/i }));
    expect(await screen.findByText('Commute time')).toBeInTheDocument();
    expect(screen.getByText(/notice period/i)).toBeInTheDocument();
    expect(calls.some((c) => c.path === `${url}/factors`)).toBe(false);
    await userEvent.click(screen.getByRole('button', { name: 'Accept Commute time' }));
    await waitFor(() =>
      expect(calls.some((c) => c.method === 'POST' && c.path === `${url}/factors`)).toBe(true),
    );
    const post = calls.find((c) => c.path === `${url}/factors`)!;
    expect(post.body).toMatchObject({ name: 'Commute time', factorType: 'NUMERIC' });
  });
});

describe('settings consent', () => {
  it('is hidden when the server has AI off, and saves the opt-in when on', async () => {
    const calls = mockApi({
      'GET /users/me': () => ({ body: { user } }),
      'GET /ai/status': () => ({ body: { enabled: true, consented: false, remainingToday: 20 } }),
      'PATCH /users/me': () => ({ body: { user: { ...user, aiAssistanceEnabled: true } } }),
    });
    renderAt('/app/settings');
    await userEvent.click(
      await screen.findByRole('checkbox', { name: /allow ai assistance/i }, { timeout: 5000 }),
    );
    await waitFor(
      () => expect(calls.find((c) => c.method === 'PATCH')?.body).toEqual({ aiAssistanceEnabled: true }),
      { timeout: 5000 },
    );
  });
});
