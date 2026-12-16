import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link } from 'react-router-dom';
import { forgotPasswordSchema, passwordSchema, type ForgotPasswordInput } from '@whatif/validation';
import { z } from 'zod';
import { AuthCard } from '@/layouts/PublicLayout';
import { Alert, Button, TextField } from '@/components/ui';
import { authApi } from './api';
import { applyFieldErrors, generalMessage } from './forms';

export function ForgotPasswordScreen() {
  const form = useForm<ForgotPasswordInput>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: '' },
  });
  const send = useMutation({
    onError: (e) => applyFieldErrors(e, form.setError),
    mutationFn: authApi.forgotPassword,
  });
  return (
    <AuthCard
      title="Reset your password"
      subtitle="Enter your email and we’ll send a reset link if an account exists."
    >
      {send.isSuccess ? (
        <Alert tone="success">{send.data.message}</Alert>
      ) : (
        <form onSubmit={form.handleSubmit((v) => send.mutate(v))} noValidate className="space-y-4">
          {send.error && <Alert tone="error">{generalMessage(send.error)}</Alert>}
          <TextField
            label="Email"
            type="email"
            autoComplete="email"
            error={form.formState.errors.email?.message}
            {...form.register('email')}
          />
          <Button type="submit" loading={send.isPending} className="w-full">
            Send reset link
          </Button>
        </form>
      )}
      <p className="mt-4 text-sm">
        <Link to="/login" className="font-medium text-brand-700 underline">
          Back to sign in
        </Link>
      </p>
    </AuthCard>
  );
}

/** Reads the one-time token from the URL fragment (never sent to servers or logs), then removes it from the address bar. */
function useFragmentToken(): string | null {
  const [token] = useState(() => new URLSearchParams(window.location.hash.slice(1)).get('token'));
  useEffect(() => {
    if (token) window.history.replaceState(null, '', window.location.pathname);
  }, [token]);
  return token;
}

const resetFormSchema = z.object({ password: passwordSchema });

export function ResetPasswordScreen() {
  const token = useFragmentToken();
  const form = useForm<{ password: string }>({
    resolver: zodResolver(resetFormSchema),
    defaultValues: { password: '' },
  });
  const reset = useMutation({
    onError: (e) => applyFieldErrors(e, form.setError),
    mutationFn: (v: { password: string }) =>
      authApi.resetPassword({ token: token ?? '', password: v.password }),
  });

  if (!token && !reset.isSuccess) {
    return (
      <AuthCard title="Link not valid">
        <Alert tone="error">This reset link is missing or incomplete. Request a new one.</Alert>
        <Link
          to="/forgot-password"
          className="mt-4 inline-flex min-h-11 items-center font-medium text-brand-700 underline"
        >
          Request a new link
        </Link>
      </AuthCard>
    );
  }
  return (
    <AuthCard title="Choose a new password">
      {reset.isSuccess ? (
        <>
          <Alert tone="success">{reset.data.message}</Alert>
          <Link
            to="/login"
            className="mt-4 inline-flex min-h-11 items-center font-medium text-brand-700 underline"
          >
            Go to sign in
          </Link>
        </>
      ) : (
        <form onSubmit={form.handleSubmit((v) => reset.mutate(v))} noValidate className="space-y-4">
          {reset.error && <Alert tone="error">{generalMessage(reset.error)}</Alert>}
          <TextField
            label="New password"
            type="password"
            autoComplete="new-password"
            error={form.formState.errors.password?.message}
            {...form.register('password')}
          />
          <Button type="submit" loading={reset.isPending} className="w-full">
            Update password
          </Button>
        </form>
      )}
    </AuthCard>
  );
}

export function VerifyEmailScreen() {
  const token = useFragmentToken();
  const verify = useMutation({ mutationFn: () => authApi.verifyEmail(token ?? '') });
  return (
    <AuthCard title="Confirm your email">
      {!token ? (
        <Alert tone="error">This confirmation link is missing or incomplete.</Alert>
      ) : verify.isSuccess ? (
        <Alert tone="success">{verify.data.message}</Alert>
      ) : (
        <div className="space-y-4">
          {verify.error && <Alert tone="error">{verify.error.message}</Alert>}
          <Button onClick={() => verify.mutate()} loading={verify.isPending}>
            Confirm email address
          </Button>
        </div>
      )}
      <Link to="/app" className="mt-4 inline-flex min-h-11 items-center font-medium text-brand-700 underline">
        Continue to the app
      </Link>
    </AuthCard>
  );
}
