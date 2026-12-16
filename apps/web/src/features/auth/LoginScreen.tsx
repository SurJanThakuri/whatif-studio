import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { loginSchema, type LoginInput } from '@whatif/validation';
import { AuthCard } from '@/layouts/PublicLayout';
import { Alert, Button, TextField } from '@/components/ui';
import { authApi } from './api';
import { applyFieldErrors, generalMessage } from './forms';
import { useSessionActions } from './useSession';

export function LoginScreen() {
  const navigate = useNavigate();
  const location = useLocation();
  const { setUser } = useSessionActions();
  const form = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });
  const login = useMutation({
    onError: (e) => applyFieldErrors(e, form.setError),
    mutationFn: authApi.login,
    onSuccess: ({ user }) => {
      setUser(user);
      const from = (location.state as { from?: string } | null)?.from;
      navigate(user.onboardingCompleted ? (from ?? '/app') : '/onboarding', { replace: true });
    },
  });
  const message = login.error ? generalMessage(login.error) : null;

  return (
    <AuthCard title="Welcome back" subtitle="Sign in to continue your decisions.">
      <form onSubmit={form.handleSubmit((v) => login.mutate(v))} noValidate className="space-y-4">
        {message && <Alert tone="error">{message}</Alert>}
        <TextField
          label="Email"
          type="email"
          autoComplete="email"
          error={form.formState.errors.email?.message}
          {...form.register('email')}
        />
        <TextField
          label="Password"
          type="password"
          autoComplete="current-password"
          error={form.formState.errors.password?.message}
          {...form.register('password')}
        />
        <Button type="submit" loading={login.isPending} className="w-full">
          Sign in
        </Button>
      </form>
      <p className="mt-4 text-sm">
        <Link to="/forgot-password" className="font-medium text-brand-700 underline">
          Forgot your password?
        </Link>
      </p>
      <p className="mt-2 text-sm text-ink-700">
        New here?{' '}
        <Link to="/register" className="font-medium text-brand-700 underline">
          Create an account
        </Link>
      </p>
    </AuthCard>
  );
}
