import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ScenarioDto } from '@whatif/contracts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { assumption, decision, readiness, variable } from '@/test/fixtures';
import { mockApi, openSection, renderAt, user } from '@/test/render';

afterEach(() => vi.unstubAllGlobals());
beforeEach(() => {
  vi.stubGlobal('matchMedia', (q: string) => ({
    matches: q.includes('1024'),
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
});

const d = decision({ status: 'ACTIVE' });
const url = `/decisions/${d.id}`;
const SID = 'a1111111-1111-4111-8111-111111111111';
const scenario: ScenarioDto = {
  id: SID,
  name: 'Conservative',
  description: 'Slower growth.',
  status: 'ACTIVE',
  copiedFromScenarioId: null,
  overrideCount: 1,
  version: 1,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
  archivedAt: null,
};
const v = variable();

function open() {
  return mockApi({
    'GET /users/me': () => ({ body: { user } }),
    [`GET ${url}`]: () => ({ body: d }),
    'GET /decisions?view=active&limit=20': () => ({ body: { items: [], nextCursor: null } }),
    [`GET ${url}/variables`]: () => ({ body: { variables: [v] } }),
    [`GET ${url}/assumptions`]: () => ({
      body: { assumptions: [assumption({ variableId: v.id, status: 'CONFIRMED', value: '3000' })] },
    }),
    [`GET ${url}/scenarios/${SID}/assumptions`]: () => ({ body: { assumptions: [] } }),
    [`GET ${url}/readiness`]: () => ({ body: readiness({ requiredTotal: 4, requiredProvided: 3 }) }),
    [`GET ${url}/scenarios/${SID}/readiness`]: () => ({ body: readiness() }),
    [`GET ${url}/scenarios`]: () => ({ body: { scenarios: [scenario] } }),
    [`GET ${url}/results`]: () => ({
      body: { scenarioId: null, scenarioName: null, latest: null, stale: false, staleReason: null },
    }),
    [`GET ${url}/scenarios/${SID}/results`]: () => ({
      body: { scenarioId: SID, scenarioName: 'Conservative', latest: null, stale: false, staleReason: null },
    }),
    [`GET ${url}/outcome`]: () => ({ body: { outcome: null, expectation: [], history: [] } }),
    [`GET ${url}/actions`]: () => ({ body: { actions: [] } }),
  });
}

describe('decision canvas', () => {
  it('opens on the canvas with a card for every part of the decision', async () => {
    open();
    renderAt(`/app/decisions/${d.id}`);
    expect(await screen.findByRole('button', { name: `Inspect: Decision: ${d.title}` })).toBeInTheDocument();
    for (const o of d.options)
      expect(screen.getByRole('button', { name: `Inspect: Option: ${o.name}` })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Inspect: Variables and assumptions' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Inspect: Trade-off comparison' })).toBeInTheDocument();
    expect((await screen.findAllByText(/not calculated yet/i)).length).toBeGreaterThan(0);
  });

  it('shows what is behind a card in the inspector, with real values and a way into the editor', async () => {
    open();
    renderAt(`/app/decisions/${d.id}`);
    await userEvent.click(await screen.findByRole('button', { name: 'Inspect: Variables and assumptions' }));
    const panel = screen.getByRole('complementary', { name: 'Inspector' });
    expect(await within(panel).findByText('Current monthly income')).toBeInTheDocument();
    expect(within(panel).getByText(/3 of 4 required inputs provided/)).toBeInTheDocument();
    expect(within(panel).getAllByText('Confirmed').length).toBeGreaterThan(0);
    await userEvent.click(within(panel).getByRole('button', { name: /edit values/i }));
    expect(await screen.findByRole('heading', { name: 'Assumptions' })).toBeInTheDocument();
  });

  it('keeps one active scenario: choosing it in the toolbar also selects it in the assumptions editor', async () => {
    const calls = open();
    renderAt(`/app/decisions/${d.id}`);
    await userEvent.click(await screen.findByRole('tab', { name: 'Conservative' }));
    await openSection('Variables & assumptions');
    const editorSelect = await screen.findByLabelText('Scenario', { exact: true });
    expect(editorSelect).toHaveValue(SID);
    expect(calls.some((c) => c.path === `${url}/scenarios/${SID}/assumptions`)).toBe(true);
  });
});
