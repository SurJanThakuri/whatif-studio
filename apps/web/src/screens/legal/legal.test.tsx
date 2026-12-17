import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { mockApi, renderAt, signedOut } from '@/test/render';

describe('legal and support pages', () => {
  it.each([
    ['/privacy', 'Privacy notice'],
    ['/terms', 'Terms of use'],
    ['/support', 'Help and feedback'],
  ])('%s is public and says plainly when no contact is configured', async (path, heading) => {
    mockApi({ 'GET /users/me': () => signedOut });
    renderAt(path);
    expect(await screen.findByRole('heading', { level: 1, name: heading })).toBeInTheDocument();
    expect(
      screen.getAllByText(/no contact|none has been configured|operator of this deployment/i).length,
    ).toBeGreaterThan(0);
  });

  it('links to them from the sign-up form', async () => {
    mockApi({ 'GET /users/me': () => signedOut });
    renderAt('/register');
    expect(await screen.findByRole('link', { name: 'terms' })).toHaveAttribute('href', '/terms');
    expect(screen.getByRole('link', { name: 'privacy notice' })).toHaveAttribute('href', '/privacy');
  });
});
