import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useNavigate } from 'react-router-dom';
import {
  changePasswordSchema,
  deleteAccountSchema,
  type ChangePasswordInput,
  type DeleteAccountInput,
} from '@whatif/validation';
import { Alert, Button, Card, TextField } from '@/components/ui';
import { authApi } from '@/features/auth/api';
import { applyFieldErrors, generalMessage } from '@/features/auth/forms';
import { useSession, useSessionActions } from '@/features/auth/useSession';
import { SystemStatus } from '@/features/health/SystemStatus';
import { AiConsentCard } from '@/features/ai/AiParts';
import { PreferencesForm } from './PreferencesForm';

function ChangePasswordCard() {
  const form = useForm<ChangePasswordInput>({
    resolver: zodResolver(changePasswordSchema),
    defaultValues: { currentPassword: '', newPassword: '' },
  });
  const change = useMutation({
    onError: (e) => applyFieldErrors(e, form.setError),
    mutationFn: authApi.changePassword,
    onSuccess: () => form.reset(),
  });
  const message = change.error ? generalMessage(change.error) : null;
  const errors = form.formState.errors;
  return (
    <Card>
      <h2 className="text-lg font-semibold">Password</h2>
      <p className="mt-1 text-sm text-ink-700">Changing your password signs you out on all other devices.</p>
      <form onSubmit={form.handleSubmit((v) => change.mutate(v))} noValidate className="mt-4 space-y-4">
        {message && <Alert tone="error">{message}</Alert>}
        {change.isSuccess && <Alert tone="success">Password updated. Other devices were signed out.</Alert>}
        <TextField
          label="Current password"
          type="password"
          autoComplete="current-password"
          error={errors.currentPassword?.message}
          {...form.register('currentPassword')}
        />
        <TextField
          label="New password"
          type="password"
          autoComplete="new-password"
          error={errors.newPassword?.message}
          {...form.register('newPassword')}
        />
        <Button type="submit" loading={change.isPending}>
          Change password
        </Button>
      </form>
    </Card>
  );
}

function DeleteAccountCard() {
  const navigate = useNavigate();
  const { clear } = useSessionActions();
  const [confirming, setConfirming] = useState(false);
  const form = useForm<DeleteAccountInput>({
    resolver: zodResolver(deleteAccountSchema),
    defaultValues: { password: '' },
  });
  const del = useMutation({
    onError: (e) => applyFieldErrors(e, form.setError),
    mutationFn: authApi.deleteAccount,
    onSuccess: () => {
      clear();
      navigate('/', { replace: true });
    },
  });
  const message = del.error ? generalMessage(del.error) : null;
  return (
    <Card className="border-bad/30">
      <h2 className="text-lg font-semibold">Delete account</h2>
      <p className="mt-1 text-sm text-ink-700">
        Your account is closed immediately and you’re signed out everywhere. Your data is permanently erased
        after a 30-day grace period, and cannot be recovered once erased. Backups may take longer to age out.
      </p>
      {!confirming ? (
        <Button variant="secondary" className="mt-4" onClick={() => setConfirming(true)}>
          Delete my account…
        </Button>
      ) : (
        <form onSubmit={form.handleSubmit((v) => del.mutate(v))} noValidate className="mt-4 space-y-4">
          {message && <Alert tone="error">{message}</Alert>}
          <TextField
            label="Confirm with your password"
            type="password"
            autoComplete="current-password"
            error={form.formState.errors.password?.message}
            {...form.register('password')}
          />
          <div className="flex gap-3">
            <Button type="submit" variant="danger" loading={del.isPending}>
              Permanently delete account
            </Button>
            <Button type="button" variant="secondary" onClick={() => setConfirming(false)}>
              Cancel
            </Button>
          </div>
        </form>
      )}
    </Card>
  );
}

function VerifyEmailCard() {
  const { data: user } = useSession();
  const resend = useMutation({ mutationFn: authApi.resendVerification });
  if (!user) return null;
  return (
    <Card>
      <h2 className="text-lg font-semibold">Email</h2>
      <p className="mt-1 text-sm text-ink-700">{user.email}</p>
      {user.emailVerified ? (
        <p className="mt-2 text-sm font-medium text-ok">✓ Confirmed</p>
      ) : (
        <div className="mt-3 space-y-3">
          <Alert tone="info">Not confirmed yet. Confirmation helps you recover your account.</Alert>
          {resend.isSuccess && <Alert tone="success">{resend.data.message}</Alert>}
          {resend.error && <Alert tone="error">{resend.error.message}</Alert>}
          <Button variant="secondary" loading={resend.isPending} onClick={() => resend.mutate()}>
            Send confirmation email
          </Button>
        </div>
      )}
    </Card>
  );
}

export function SettingsScreen() {
  const { data: user } = useSession();
  if (!user) return null;
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
      <Card>
        <h2 className="text-lg font-semibold">Profile and preferences</h2>
        <div className="mt-4">
          <PreferencesForm user={user} submitLabel="Save changes" />
        </div>
      </Card>
      <VerifyEmailCard />
      <AiConsentCard />
      <ChangePasswordCard />
      <SystemStatus />
      <DeleteAccountCard />
    </div>
  );
}
