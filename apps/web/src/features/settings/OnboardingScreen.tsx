import { useMutation } from '@tanstack/react-query';
import { Navigate, useNavigate } from 'react-router-dom';
import { Button, Card } from '@/components/ui';
import { authApi } from '@/features/auth/api';
import { useSession, useSessionActions } from '@/features/auth/useSession';
import { PreferencesForm } from './PreferencesForm';

export function OnboardingScreen() {
  const { data: user } = useSession();
  const { setUser } = useSessionActions();
  const navigate = useNavigate();
  const skip = useMutation({
    mutationFn: () => authApi.updateProfile({ completeOnboarding: true }),
    onSuccess: ({ user: updated }) => {
      setUser(updated);
      navigate('/app', { replace: true });
    },
  });
  if (!user) return null;
  if (user.onboardingCompleted) return <Navigate to="/app" replace />;
  return (
    <div className="mx-auto max-w-lg px-4 py-10">
      <h1 className="text-2xl font-semibold tracking-tight">
        Welcome{user.displayName ? `, ${user.displayName}` : ''}
      </h1>
      <p className="mt-2 text-ink-700">
        WhatIf Studio helps you explore decisions using your own assumptions. It shows projections, not
        predictions, and never decides for you. Set a few preferences now — you can change them any time.
      </p>
      <Card className="mt-6">
        <PreferencesForm
          user={user}
          submitLabel="Save and continue"
          completeOnboarding
          onSaved={() => navigate('/app', { replace: true })}
          secondary={
            <Button variant="ghost" type="button" loading={skip.isPending} onClick={() => skip.mutate()}>
              Skip for now
            </Button>
          }
        />
      </Card>
    </div>
  );
}
