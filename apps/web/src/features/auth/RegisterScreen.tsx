import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { useForm } from 'react-hook-form';
import type { AuthResponse, RegisterPendingResponse } from '@whatif/contracts';
import { Link, useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { emailSchema, PASSWORD_MIN, passwordSchema, type RegisterInput } from '@whatif/validation';
import { AuthCard } from '@/layouts/PublicLayout';
import { Alert, Button, TextField } from '@/components/ui';
import { authApi } from './api';
import { applyFieldErrors, generalMessage } from './forms';
import { useSessionActions } from './useSession';

// The optional name field is an empty string in the form; it is omitted from the request when blank.
const formSchema = z.object({
  email: emailSchema,
  password: passwordSchema,
  displayName: z.string().trim().max(80, 'Name is too long'),
});
type FormValues = z.infer<typeof formSchema>;

export function RegisterScreen() {
  const navigate = useNavigate();
  const { setUser } = useSessionActions();
  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: { email: '', password: '', displayName: '' },
  });
  const register = useMutation({
    onError: (e) => applyFieldErrors(e, form.setError),
    mutationFn: (v: FormValues): Promise<AuthResponse | RegisterPendingResponse> =>
      authApi.register({ ...v, displayName: v.displayName || undefined } satisfies RegisterInput),
    onSuccess: (res) => {
      if ('user' in res) {
        setUser(res.user);
        navigate('/onboarding', { replace: true });
      }
    },
  });
  // Verify mode: the answer is the same whether or not the email already has an account.
  const pending = register.data && 'status' in register.data ? register.data : null;
  const message = register.error ? generalMessage(register.error) : null;
  const errors = form.formState.errors;

  if (pending) {
    return (
      <AuthCard title="Check your email" subtitle={pending.message}>
        <p className="text-sm text-ink-700">
          We sent a message to {form.getValues('email')}. Open the link in it to confirm your address, then
          sign in. The link works for 24 hours.
        </p>
        <p className="mt-4 text-sm text-ink-700">
          <Link to="/login" className="font-medium text-brand-700 underline">
            Go to sign in
          </Link>
        </p>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      title="Create your account"
      subtitle="Private by default. We only ask for what the product needs."
    >
      <form onSubmit={form.handleSubmit((v) => register.mutate(v))} noValidate className="space-y-4">
        {message && <Alert tone="error">{message}</Alert>}
        <TextField
          label="Name (optional)"
          autoComplete="name"
          error={errors.displayName?.message}
          {...form.register('displayName')}
        />
        <TextField
          label="Email"
          type="email"
          autoComplete="email"
          error={errors.email?.message}
          {...form.register('email')}
        />
        <TextField
          label="Password"
          type="password"
          autoComplete="new-password"
          hint={`At least ${PASSWORD_MIN} characters. A short passphrase of a few words works well.`}
          error={errors.password?.message}
          {...form.register('password')}
        />
        <p className="text-sm text-ink-500">
          By creating an account you agree to the{' '}
          <Link to="/terms" className="underline">
            terms
          </Link>{' '}
          and have read the{' '}
          <Link to="/privacy" className="underline">
            privacy notice
          </Link>
          .
        </p>
        <Button type="submit" loading={register.isPending} className="w-full">
          Create account
        </Button>
      </form>
      <p className="mt-4 text-sm text-ink-700">
        Already have an account?{' '}
        <Link to="/login" className="font-medium text-brand-700 underline">
          Sign in
        </Link>
      </p>
    </AuthCard>
  );
}
