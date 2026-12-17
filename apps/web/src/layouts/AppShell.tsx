import { useMutation } from '@tanstack/react-query';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { OfflineBanner } from '@/components/ui';
import { authApi } from '@/features/auth/api';
import { useSession, useSessionActions } from '@/features/auth/useSession';
import { LegalLinks } from '@/screens/legal/LegalPage';

const nav = [
  { to: '/app', label: 'Decisions', end: true },
  { to: '/app/settings', label: 'Settings', end: false },
];

/** Authenticated shell. The three-area decision workspace is layered into this in M03/M07. */
export function AppShell() {
  const { data: user } = useSession();
  const { clear } = useSessionActions();
  const navigate = useNavigate();
  const logout = useMutation({
    mutationFn: authApi.logout,
    // Sign out locally even if the request fails; the server session expires on its own.
    onSettled: () => {
      clear();
      navigate('/login', { replace: true });
    },
  });
  return (
    <div className="flex min-h-full flex-col md:flex-row">
      <div className="md:hidden">
        <OfflineBanner />
      </div>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:m-2 focus:rounded focus:bg-surface focus:p-2"
      >
        Skip to content
      </a>
      <header className="flex items-center justify-between gap-2 border-b border-line bg-surface px-4 py-3 md:w-60 md:flex-col md:items-stretch md:justify-start md:gap-8 md:border-r md:border-b-0 md:px-5 md:py-6">
        <span className="text-lg font-semibold tracking-tight">
          WhatIf <span className="text-brand-700">Studio</span>
        </span>
        <nav aria-label="Primary" className="flex gap-1 md:flex-col">
          {nav.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `flex min-h-11 items-center rounded-lg px-3 text-sm font-medium ${isActive ? 'bg-brand-50 text-brand-700' : 'text-ink-700 hover:bg-canvas'}`
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>
        <div className="hidden text-sm text-ink-500 md:mt-auto md:block">
          <LegalLinks />
        </div>
        <div className="hidden md:block">
          <p className="truncate text-sm text-ink-500" title={user?.email}>
            {user?.email}
          </p>
          <button
            type="button"
            onClick={() => logout.mutate()}
            className="mt-1 flex min-h-11 items-center rounded-lg px-3 text-sm font-medium text-ink-700 hover:bg-canvas"
          >
            Sign out
          </button>
        </div>
        <button
          type="button"
          onClick={() => logout.mutate()}
          className="min-h-11 rounded-lg px-3 text-sm font-medium text-ink-700 hover:bg-canvas md:hidden"
        >
          Sign out
        </button>
      </header>
      <main id="main" className="flex-1 px-4 py-8 md:px-10 md:py-12">
        <div className="mx-auto max-w-3xl">
          <div className="hidden md:block">
            <OfflineBanner />
          </div>
          <Outlet />
        </div>
      </main>
    </div>
  );
}
