import { SystemStatus } from '@/features/health/SystemStatus';
import { useSession } from '@/features/auth/useSession';

export function HomeScreen() {
  const { data: user } = useSession();
  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">
          Hello{user?.displayName ? `, ${user.displayName}` : ''}
        </h1>
        <p className="mt-3 text-ink-700">
          Your account is ready. Decision spaces — options, factors, scenarios and comparisons — arrive in the
          next milestone.
        </p>
      </div>
      <SystemStatus />
    </div>
  );
}
