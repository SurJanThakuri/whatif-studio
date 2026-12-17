import { Link, Outlet } from 'react-router-dom';
import { LegalLinks } from '@/screens/legal/LegalPage';

export function PublicLayout() {
  return (
    <div className="flex min-h-full flex-col">
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between px-4 py-5">
        <Link to="/" className="text-lg font-semibold tracking-tight">
          WhatIf <span className="text-brand-700">Studio</span>
        </Link>
        <nav aria-label="Account" className="flex items-center gap-1 text-sm font-medium">
          <Link
            to="/login"
            className="flex min-h-11 items-center rounded-lg px-3 text-ink-700 hover:bg-surface"
          >
            Sign in
          </Link>
          <Link
            to="/register"
            className="flex min-h-11 items-center rounded-lg bg-brand-700 px-4 text-white hover:bg-brand-600"
          >
            Get started
          </Link>
        </nav>
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 pb-16">
        <Outlet />
      </main>
      <footer className="border-t border-line px-4 py-6 text-center text-sm text-ink-500">
        WhatIf Studio shows projections from your own assumptions. It does not predict outcomes or give
        financial advice.
        <div className="mt-3">
          <LegalLinks />
        </div>
      </footer>
    </div>
  );
}

/** Narrow centered column for auth forms. */
export function AuthCard({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="mx-auto mt-6 w-full max-w-md md:mt-14">
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      {subtitle && <p className="mt-2 text-ink-700">{subtitle}</p>}
      <div className="mt-6 rounded-card border border-line bg-surface p-5 md:p-6">{children}</div>
    </div>
  );
}
