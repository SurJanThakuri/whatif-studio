import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { FullPageSpinner, ErrorState } from '@/components/ui';
import { useSession } from './useSession';

/** Protected route layout. Signed-out users go to /login and return afterwards. */
export function RequireAuth() {
  const { data, isPending, isError, refetch } = useSession();
  const location = useLocation();
  if (isPending) return <FullPageSpinner label="Checking your session…" />;
  if (isError) return <ErrorState title="Can’t reach the server" onRetry={() => void refetch()} />;
  if (!data) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return <Outlet />;
}

/** Keeps signed-in users away from login/register. */
export function RedirectIfSignedIn() {
  const { data, isPending } = useSession();
  if (isPending) return <FullPageSpinner label="Loading…" />;
  if (data) return <Navigate to={data.onboardingCompleted ? '/app' : '/onboarding'} replace />;
  return <Outlet />;
}
