import { NavLink, Outlet } from 'react-router-dom';

const nav = [{ to: '/', label: 'Home' }];

/** Responsive shell. Workspace-specific three-area layout is added in M03/M07. */
export function AppShell() {
  return (
    <div className="flex min-h-full flex-col md:flex-row">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:m-2 focus:rounded focus:bg-surface focus:p-2"
      >
        Skip to content
      </a>
      <header className="flex items-center justify-between border-b border-line bg-surface px-4 py-3 md:w-60 md:flex-col md:items-stretch md:justify-start md:gap-8 md:border-r md:border-b-0 md:px-5 md:py-6">
        <span className="text-lg font-semibold tracking-tight text-ink-900">
          WhatIf <span className="text-brand-700">Studio</span>
        </span>
        <nav aria-label="Primary" className="flex gap-1 md:flex-col">
          {nav.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end
              className={({ isActive }) =>
                `flex min-h-11 items-center rounded-lg px-3 text-sm font-medium ${isActive ? 'bg-brand-50 text-brand-700' : 'text-ink-700 hover:bg-canvas'}`
              }
            >
              {item.label}
            </NavLink>
          ))}
        </nav>
      </header>
      <main id="main" className="flex-1 px-4 py-8 md:px-10 md:py-12">
        <div className="mx-auto max-w-2xl">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
