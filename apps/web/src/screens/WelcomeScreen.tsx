import { SystemStatus } from '@/features/health/SystemStatus';

export function WelcomeScreen() {
  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight text-balance">
          Your personal decision workspace
        </h1>
        <p className="mt-3 text-ink-700">
          Explore possibilities, compare scenarios and understand trade-offs. WhatIf Studio shows projections
          based on your own assumptions — it never predicts the future or decides for you.
        </p>
        <p className="mt-3 text-sm text-ink-500">
          Accounts and decision spaces arrive in the next milestones.
        </p>
      </div>
      <SystemStatus />
    </div>
  );
}
