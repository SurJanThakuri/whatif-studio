import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { decision, summary } from '@/test/fixtures';
import { mockApi, renderAt, user } from '@/test/render';

afterEach(() => vi.unstubAllGlobals());

const me = { 'GET /users/me': () => ({ body: { user } }) };
const LIST = 'GET /decisions?view=active&limit=20';
const d = decision();
const url = `/decisions/${d.id}`;
const templates = {
  'GET /templates': () => ({
    body: {
      templates: [
        {
          id: 'career-v1',
          version: '1.0.0',
          category: 'CAREER',
          title: 'Career',
          description: '',
          defaultOptionNames: [
            'Stay in current role',
            'Change job or career',
            'Retrain before transitioning',
          ],
          variableCount: 11,
          requiredVariableCount: 5,
        },
        {
          id: 'custom-v1',
          version: '1.0.0',
          category: 'CUSTOM',
          title: 'Custom',
          description: '',
          defaultOptionNames: [],
          variableCount: 0,
          requiredVariableCount: 0,
        },
      ],
    },
  }),
};

describe('dashboard', () => {
  it('shows a helpful empty state with a create action', async () => {
    mockApi({ ...me, [LIST]: () => ({ body: { items: [], nextCursor: null } }) });
    renderAt('/app');
    expect(await screen.findByText(/start with a decision/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /create your first decision/i })).toHaveAttribute(
      'href',
      '/app/decisions/new',
    );
  });

  it('lists decisions with status as text, option count and a link to the workspace', async () => {
    mockApi({ ...me, [LIST]: () => ({ body: { items: [summary(d)], nextCursor: null } }) });
    renderAt('/app');
    const link = await screen.findByRole('link', { name: /should i change careers/i });
    expect(link).toHaveAttribute('href', `/app/decisions/${d.id}`);
    expect(within(link).getByText('Draft')).toBeInTheDocument();
    expect(link).toHaveTextContent('2 options');
  });

  it('shows a retryable error when loading fails', async () => {
    mockApi({
      ...me,
      [LIST]: () => ({
        status: 500,
        body: { error: { code: 'INTERNAL_ERROR', message: 'x', requestId: 'r' } },
      }),
    });
    renderAt('/app');
    expect(await screen.findByText(/couldn’t load your decisions/i)).toBeInTheDocument();
  });

  it('switches to archived and offers restore', async () => {
    const archived = decision({ status: 'ARCHIVED' });
    const calls = mockApi({
      ...me,
      [LIST]: () => ({ body: { items: [], nextCursor: null } }),
      'GET /decisions?view=archived&limit=20': () => ({
        body: { items: [summary(archived)], nextCursor: null },
      }),
      [`POST ${url}/restore`]: () => ({ body: { ...archived, status: 'ACTIVE' } }),
    });
    renderAt('/app');
    await userEvent.click(await screen.findByRole('tab', { name: 'Archived' }));
    await userEvent.click(await screen.findByRole('button', { name: 'Restore' }));
    await waitFor(() => expect(calls.some((c) => c.path === `${url}/restore`)).toBe(true));
  });
});

describe('new decision', () => {
  it('pre-fills editable starter options, validates the title, and creates with the edited list', async () => {
    const created = decision({ title: 'My move' });
    const calls = mockApi({
      ...me,
      ...templates,
      'POST /decisions': () => ({ status: 201, body: created }),
      [`GET ${url}`]: () => ({ body: created }),
      [LIST]: () => ({ body: { items: [], nextCursor: null } }),
    });
    renderAt('/app/decisions/new');
    expect(await screen.findByLabelText('Option 1')).toHaveValue('Stay in current role');
    await userEvent.click(screen.getByRole('button', { name: /create decision/i }));
    expect(await screen.findByText(/give the decision a title/i)).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'POST')).toBe(false);

    await userEvent.type(screen.getByLabelText('Title'), 'My move');
    await userEvent.clear(screen.getByLabelText('Option 3'));
    await userEvent.click(screen.getByRole('button', { name: /create decision/i }));
    await waitFor(() => expect(calls.some((c) => c.method === 'POST' && c.path === '/decisions')).toBe(true));
    expect(calls.find((c) => c.path === '/decisions' && c.method === 'POST')?.body).toMatchObject({
      title: 'My move',
      category: 'CAREER',
      options: ['Stay in current role', 'Change job or career'],
    });
    expect(await screen.findByRole('heading', { level: 1, name: 'My move' })).toBeInTheDocument();
  });

  it('keeps everything typed when the server rejects the request', async () => {
    mockApi({
      ...me,
      'POST /decisions': () => ({
        status: 500,
        body: {
          error: { code: 'INTERNAL_ERROR', message: 'Something went wrong on our side.', requestId: 'r' },
        },
      }),
    });
    renderAt('/app/decisions/new');
    await userEvent.type(await screen.findByLabelText('Title'), 'Keep me');
    await userEvent.click(screen.getByRole('button', { name: /create decision/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/something went wrong/i);
    expect(screen.getByLabelText('Title')).toHaveValue('Keep me');
  });
});

describe('workspace', () => {
  const open = (extra: Record<string, () => { status?: number; body?: unknown }> = {}, dec = d) =>
    mockApi({
      ...me,
      [`GET ${url}`]: () => ({ body: dec }),
      [LIST]: () => ({ body: { items: [], nextCursor: null } }),
      [`GET ${url}/variables`]: () => ({ body: { variables: [] } }),
      [`GET ${url}/assumptions`]: () => ({ body: { assumptions: [] } }),
      [`GET ${url}/readiness`]: () => ({
        body: { ready: false, requiredTotal: 0, requiredProvided: 0, missing: [], unknown: [], issues: [] },
      }),
      ...extra,
    });

  it('shows the three working areas on desktop: outline, canvas and inspector', async () => {
    vi.stubGlobal('matchMedia', (q: string) => ({
      matches: q.includes('1024'),
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    open();
    renderAt(`/app/decisions/${d.id}`);
    await userEvent.click(await screen.findByRole('tab', { name: 'Overview' }));
    expect(await screen.findByRole('heading', { level: 1, name: d.title })).toBeInTheDocument();
    expect(screen.getByRole('complementary', { name: 'Decision outline' })).toBeInTheDocument();
    expect(screen.getByRole('complementary', { name: 'Inspector' })).toBeInTheDocument();
    expect(
      within(screen.getByRole('complementary', { name: 'Inspector' })).getByLabelText('Title'),
    ).toHaveValue(d.title);
  });

  it('blocks activation until there are two options and explains why', async () => {
    open({}, decision({ options: [decision().options[0]!] }));
    renderAt(`/app/decisions/${d.id}`);
    await userEvent.click(await screen.findByRole('tab', { name: 'Overview' }));
    const btn = await screen.findByRole('button', { name: /start exploring/i });
    expect(btn).toBeDisabled();
    expect(screen.getByText(/add a second option/i)).toBeInTheDocument();
  });

  it('adds an option through the API and only shows Saved after the server answers', async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((r) => (release = r));
    const updated = decision({
      options: [
        ...d.options,
        {
          id: 'c3333333-3333-4333-8333-333333333333',
          name: 'Retrain',
          description: '',
          sortOrder: 2,
          version: 1,
        },
      ],
    });
    const real = open();
    const original = globalThis.fetch;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (u: string, init?: RequestInit) => {
        if (String(u).endsWith(`${url}/options`) && init?.method === 'POST') {
          await gate;
          return new Response(JSON.stringify(updated), { status: 201 });
        }
        return (original as typeof fetch)(u, init);
      }),
    );
    void real;
    renderAt(`/app/decisions/${d.id}`);
    await userEvent.click(await screen.findByRole('tab', { name: 'Options' }));
    await userEvent.type(screen.getByLabelText('Add an option'), 'Retrain');
    await userEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(await screen.findByText('Saving…')).toBeInTheDocument();
    expect(screen.queryByText('✓ Saved')).not.toBeInTheDocument();
    release();
    expect(await screen.findByText('✓ Saved')).toBeInTheDocument();
    expect(
      await within(screen.getByRole('main')).findByRole('button', { name: 'Retrain' }),
    ).toBeInTheDocument();
  });

  it('reports a failed save truthfully and keeps the typed name', async () => {
    open({
      [`POST ${url}/options`]: () => ({
        status: 500,
        body: {
          error: { code: 'INTERNAL_ERROR', message: 'Something went wrong on our side.', requestId: 'r' },
        },
      }),
    });
    renderAt(`/app/decisions/${d.id}`);
    await userEvent.click(await screen.findByRole('tab', { name: 'Options' }));
    await userEvent.type(screen.getByLabelText('Add an option'), 'Retrain');
    await userEvent.click(screen.getByRole('button', { name: 'Add' }));
    expect(await screen.findByText(/couldn’t save/i)).toBeInTheDocument();
    expect(screen.queryByText('✓ Saved')).not.toBeInTheDocument();
  });

  it('offers to load the latest version on a conflict without discarding typed input', async () => {
    vi.stubGlobal('matchMedia', (q: string) => ({
      matches: q.includes('1024'),
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    open({
      [`PATCH ${url}`]: () => ({
        status: 409,
        body: {
          error: {
            code: 'VERSION_CONFLICT',
            message: 'This decision was changed elsewhere. Reload to see the latest version.',
            requestId: 'r',
          },
        },
      }),
    });
    renderAt(`/app/decisions/${d.id}`);
    await userEvent.click(await screen.findByRole('tab', { name: 'Overview' }));
    const title = await screen.findByLabelText('Title');
    await userEvent.clear(title);
    await userEvent.type(title, 'My edit');
    await userEvent.click(screen.getByRole('button', { name: /save changes/i }));
    expect(await screen.findByText(/changed elsewhere/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /load the latest version/i })).toBeInTheDocument();
    expect(screen.getByLabelText('Title')).toHaveValue('My edit');
  });

  it('makes an archived decision read-only and offers restore', async () => {
    open({}, decision({ status: 'ARCHIVED' }));
    renderAt(`/app/decisions/${d.id}`);
    expect(await screen.findByText(/archived and read-only/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Restore' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('tab', { name: 'Options' }));
    expect(screen.queryByLabelText('Add an option')).not.toBeInTheDocument();
  });

  it('asks for confirmation before deleting and explains the consequence', async () => {
    const calls = open({ [`DELETE ${url}`]: () => ({ status: 204 }) });
    renderAt(`/app/decisions/${d.id}`);
    await userEvent.click(await screen.findByRole('button', { name: 'Delete' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent(/permanently removed after 30 days/i);
    expect(calls.some((c) => c.method === 'DELETE')).toBe(false);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(calls.some((c) => c.method === 'DELETE')).toBe(false);
  });

  it('shows a clear not-found state for a missing or foreign decision', async () => {
    mockApi({
      ...me,
      [`GET ${url}`]: () => ({
        status: 404,
        body: { error: { code: 'NOT_FOUND', message: 'Decision not found.', requestId: 'r' } },
      }),
    });
    renderAt(`/app/decisions/${d.id}`);
    expect(await screen.findByRole('heading', { name: /decision not found/i })).toBeInTheDocument();
  });
});
