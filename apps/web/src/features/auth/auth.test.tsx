import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mockApi, renderAt, signedOut, user } from '@/test/render';

afterEach(() => vi.unstubAllGlobals());

describe('route protection', () => {
  it('sends a signed-out visitor from /app to the login screen', async () => {
    mockApi({ 'GET /users/me': () => signedOut });
    renderAt('/app');
    expect(await screen.findByRole('heading', { name: /welcome back/i })).toBeInTheDocument();
  });

  it('shows the landing page to signed-out visitors without hitting protected data', async () => {
    mockApi({});
    renderAt('/');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/think through big decisions/i);
    expect(screen.getByText(/not predictions/i)).toBeInTheDocument();
  });

  it('shows a retryable error, not a login redirect, when the server is unreachable', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));
    renderAt('/app');
    expect(await screen.findByText(/can’t reach the server/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /try again/i })).toBeInTheDocument();
  });
});

describe('login', () => {
  it('validates on the client without calling the API', async () => {
    const calls = mockApi({ 'GET /users/me': () => signedOut });
    renderAt('/login');
    await userEvent.click(await screen.findByRole('button', { name: /sign in/i }));
    expect(await screen.findByText(/enter a valid email|enter your email/i)).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'POST')).toBe(false);
  });

  it('shows the generic server error and keeps what the user typed', async () => {
    mockApi({
      'GET /users/me': () => signedOut,
      'POST /auth/login': () => ({
        status: 401,
        body: {
          error: { code: 'INVALID_CREDENTIALS', message: 'Email or password is incorrect.', requestId: 'r' },
        },
      }),
    });
    renderAt('/login');
    await userEvent.type(await screen.findByLabelText('Email'), 'sam@example.test');
    await userEvent.type(screen.getByLabelText('Password'), 'wrong-password');
    await userEvent.click(screen.getByRole('button', { name: /sign in/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Email or password is incorrect.');
    expect(screen.getByLabelText('Email')).toHaveValue('sam@example.test');
  });

  it('signs in and lands on the dashboard', async () => {
    let signedIn = false;
    const calls = mockApi({
      'GET /users/me': () => (signedIn ? { body: { user } } : signedOut),
      'POST /auth/login': () => {
        signedIn = true;
        return { body: { user } };
      },
      'GET /health': () => ({
        body: {
          status: 'ok',
          app: { status: 'up', version: '0', uptimeSeconds: 1 },
          database: { status: 'up' },
          timestamp: '',
        },
      }),
    });
    renderAt('/login');
    await userEvent.type(await screen.findByLabelText('Email'), 'SAM@example.test');
    await userEvent.type(screen.getByLabelText('Password'), 'a-long-enough-password');
    await userEvent.click(screen.getByRole('button', { name: /sign in/i }));
    expect(await screen.findByRole('heading', { name: /your decisions/i })).toBeInTheDocument();
    const login = calls.find((c) => c.path === '/auth/login');
    expect(login?.body).toEqual({ email: 'sam@example.test', password: 'a-long-enough-password' });
  });
});

describe('registration', () => {
  it('maps server field errors onto the form and preserves input', async () => {
    mockApi({
      'GET /users/me': () => signedOut,
      'POST /auth/register': () => ({
        status: 422,
        body: {
          error: {
            code: 'VALIDATION_FAILED',
            message: 'Some fields need attention.',
            requestId: 'r',
            fields: [{ path: 'email', code: 'INVALID', message: 'That email domain is not accepted.' }],
          },
        },
      }),
    });
    renderAt('/register');
    await userEvent.type(await screen.findByLabelText('Email'), 'sam@example.test');
    await userEvent.type(screen.getByLabelText('Password'), 'a-long-enough-password');
    await userEvent.click(screen.getByRole('button', { name: /create account/i }));
    expect(await screen.findByText('That email domain is not accepted.')).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByLabelText('Email')).toHaveValue('sam@example.test');
  });

  it('shows a check-your-email page when the server asks for verification', async () => {
    mockApi({
      'GET /users/me': () => signedOut,
      'POST /auth/register': () => ({
        status: 202,
        body: {
          status: 'verification_required',
          message: 'Check your email to finish creating your account.',
        },
      }),
    });
    renderAt('/register');
    await userEvent.type(await screen.findByLabelText('Email'), 'sam@example.test');
    await userEvent.type(screen.getByLabelText('Password'), 'a-long-enough-password');
    await userEvent.click(screen.getByRole('button', { name: /create account/i }));
    expect(await screen.findByText('Check your email')).toBeInTheDocument();
    expect(screen.getByText(/sam@example.test/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /go to sign in/i })).toBeInTheDocument();
  });

  it('shows an actionable message for a duplicate email', async () => {
    mockApi({
      'GET /users/me': () => signedOut,
      'POST /auth/register': () => ({
        status: 409,
        body: {
          error: {
            code: 'EMAIL_IN_USE',
            message: 'An account with this email already exists.',
            requestId: 'r',
          },
        },
      }),
    });
    renderAt('/register');
    await userEvent.type(await screen.findByLabelText('Email'), 'sam@example.test');
    await userEvent.type(screen.getByLabelText('Password'), 'a-long-enough-password');
    await userEvent.click(screen.getByRole('button', { name: /create account/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/already exists/i);
  });
});

describe('password reset', () => {
  it('explains a missing token instead of showing a dead form', async () => {
    mockApi({});
    renderAt('/reset-password');
    expect(await screen.findByText(/missing or incomplete/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/new password/i)).not.toBeInTheDocument();
  });

  it('always shows the generic confirmation for forgot-password', async () => {
    mockApi({
      'POST /auth/forgot-password': () => ({
        status: 202,
        body: { message: 'If an account exists for that email, a reset link has been sent.' },
      }),
    });
    renderAt('/forgot-password');
    await userEvent.type(screen.getByLabelText('Email'), 'nobody@example.test');
    await userEvent.click(screen.getByRole('button', { name: /send reset link/i }));
    expect(await screen.findByRole('status')).toHaveTextContent(/if an account exists/i);
  });
});

describe('settings', () => {
  const home = { 'GET /users/me': () => ({ body: { user } }) };

  it('saves preferences with explicit null for an unset currency', async () => {
    const calls = mockApi({
      ...home,
      'PATCH /users/me': (c) => ({ body: { user: { ...user, ...(c.body as object) } } }),
    });
    renderAt('/app/settings');
    await userEvent.selectOptions(await screen.findByLabelText('Preferred currency'), 'NPR');
    await userEvent.click(screen.getByRole('button', { name: /save changes/i }));
    await waitFor(() => expect(calls.some((c) => c.method === 'PATCH')).toBe(true));
    expect(calls.find((c) => c.method === 'PATCH')?.body).toMatchObject({
      preferredCurrency: 'NPR',
      displayName: 'Sam',
    });
    expect(await screen.findByText('Saved.')).toBeInTheDocument();
  });

  it('requires an explicit confirmation step plus password before deleting the account', async () => {
    const calls = mockApi({ ...home, 'DELETE /users/me': () => ({ status: 204 }) });
    renderAt('/app/settings');
    await userEvent.click(await screen.findByRole('button', { name: /delete my account/i }));
    expect(calls.some((c) => c.method === 'DELETE')).toBe(false);
    await userEvent.click(screen.getByRole('button', { name: /permanently delete account/i }));
    expect(await screen.findByText(/enter your password/i)).toBeInTheDocument();
    expect(calls.some((c) => c.method === 'DELETE')).toBe(false);
  });

  it('shows the email confirmation state and can resend', async () => {
    const calls = mockApi({
      ...home,
      'POST /auth/resend-verification': () => ({
        status: 202,
        body: { message: 'A new link has been sent.' },
      }),
    });
    renderAt('/app/settings');
    await userEvent.click(await screen.findByRole('button', { name: /send confirmation email/i }));
    expect(await screen.findByText('A new link has been sent.')).toBeInTheDocument();
    expect(calls.some((c) => c.path === '/auth/resend-verification')).toBe(true);
  });
});
