import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import type { UserDto } from '@whatif/contracts';
import { localeSchema, timezoneSchema } from '@whatif/validation';
import { Alert, Button, SelectField, TextField } from '@/components/ui';
import { authApi } from '@/features/auth/api';
import { applyFieldErrors, generalMessage } from '@/features/auth/forms';
import { useSessionActions } from '@/features/auth/useSession';
import { currencyOptions, LOCALES, timezoneOptions } from './options';

const formSchema = z.object({
  displayName: z.string().trim().max(80, 'Name is too long'),
  locale: localeSchema,
  timezone: timezoneSchema,
  preferredCurrency: z.string(),
});
type FormValues = z.infer<typeof formSchema>;

/** Shared by onboarding and settings. Currency is a display preference only and may stay unset. */
export function PreferencesForm({
  user,
  submitLabel,
  completeOnboarding,
  onSaved,
  secondary,
}: {
  user: UserDto;
  submitLabel: string;
  completeOnboarding?: boolean;
  onSaved?: () => void;
  secondary?: React.ReactNode;
}) {
  const { setUser } = useSessionActions();
  const currencies = useMemo(() => currencyOptions(user.locale), [user.locale]);
  const zones = useMemo(timezoneOptions, []);
  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      displayName: user.displayName ?? '',
      locale: user.locale,
      timezone: user.timezone,
      preferredCurrency: user.preferredCurrency ?? '',
    },
  });
  const save = useMutation({
    onError: (e) => applyFieldErrors(e, form.setError),
    mutationFn: (v: FormValues) =>
      authApi.updateProfile({
        displayName: v.displayName.trim() || null,
        locale: v.locale,
        timezone: v.timezone,
        preferredCurrency: v.preferredCurrency || null,
        ...(completeOnboarding ? { completeOnboarding: true as const } : {}),
      }),
    onSuccess: ({ user: updated }) => {
      setUser(updated);
      form.reset(form.getValues());
      onSaved?.();
    },
  });
  const message = save.error ? generalMessage(save.error) : null;
  const errors = form.formState.errors;

  return (
    <form onSubmit={form.handleSubmit((v) => save.mutate(v))} noValidate className="space-y-4">
      {message && <Alert tone="error">{message}</Alert>}
      {save.isSuccess && !completeOnboarding && !form.formState.isDirty && (
        <Alert tone="success">Saved.</Alert>
      )}
      <TextField
        label="Display name"
        autoComplete="name"
        error={errors.displayName?.message}
        {...form.register('displayName')}
      />
      <SelectField
        label="Language and number format"
        error={errors.locale?.message}
        {...form.register('locale')}
      >
        {!LOCALES.some(([c]) => c === user.locale) && <option value={user.locale}>{user.locale}</option>}
        {LOCALES.map(([code, name]) => (
          <option key={code} value={code}>
            {name}
          </option>
        ))}
      </SelectField>
      <SelectField label="Time zone" error={errors.timezone?.message} {...form.register('timezone')}>
        {zones.map((z) => (
          <option key={z} value={z}>
            {z}
          </option>
        ))}
      </SelectField>
      <SelectField
        label="Preferred currency"
        hint="Only used as a suggestion. You’ll always confirm the currency on each decision."
        error={errors.preferredCurrency?.message}
        {...form.register('preferredCurrency')}
      >
        <option value="">No preference</option>
        {currencies.map(([code, name]) => (
          <option key={code} value={code}>
            {name}
          </option>
        ))}
      </SelectField>
      <div className="flex flex-wrap gap-3">
        <Button type="submit" loading={save.isPending}>
          {submitLabel}
        </Button>
        {secondary}
      </div>
    </form>
  );
}
