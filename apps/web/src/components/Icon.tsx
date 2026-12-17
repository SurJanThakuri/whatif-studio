/** Small outline icon set (24px grid, 2px stroke), drawn in-app so nothing is fetched from a third party. */
const PATHS = {
  flag: 'M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1zM4 22v-7',
  tune: 'M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1M15 4v4M9 10v4M17 16v4',
  work: 'M3 8h18v12H3zM8 8V5h8v3M3 13h18',
  trend: 'M3 17l6-6 4 4 8-8M15 7h6v6',
  school: 'M2 9l10-5 10 5-10 5zM6 11v5c0 1 3 3 6 3s6-2 6-3v-5',
  data: 'M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3-3.6 3-8 3-8-1.3-8-3zM4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6',
  layers: 'M12 3l9 5-9 5-9-5zM3 12.5l9 5 9-5M3 17l9 5 9-5',
  compare: 'M7 7h13M16 3l4 4-4 4M17 17H4M8 13l-4 4 4 4',
  task: 'M9 11l3 3L22 4M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11',
  settings:
    'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM12 2v3M12 19v3M4.9 4.9L7 7M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1L7 17M17 7l2.1-2.1',
  dashboard: 'M3 3h7v9H3zM14 3h7v5h-7zM14 12h7v9h-7zM3 16h7v5H3z',
  branch: 'M6 3v12M18 9a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 21a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM18 9a9 9 0 0 1-9 9',
  grid: 'M3 3h7v7H3zM14 3h7v7h-7zM14 14h7v7h-7zM3 14h7v7H3z',
  history: 'M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l4 2',
  menu: 'M4 6h16M4 12h16M4 18h16',
  close: 'M6 6l12 12M18 6L6 18',
  right: 'M9 6l6 6-6 6',
  down: 'M6 9l6 6 6-6',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  fit: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
  share: 'M12 3v12M7 8l5-5 5 5M5 14v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5',
  check: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM8 12l3 3 5-6',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  play: 'M13 2L4 14h7l-1 8 9-12h-7z',
  back: 'M19 12H5M12 19l-7-7 7-7',
  tree: 'M4 4h6v6H4zM14 4h6v6h-6zM9 17h6v4H9zM7 10v3h10v-3M12 13v4',
  out: 'M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9',
  info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v5M12 8h.01',
} as const;

export type IconName = keyof typeof PATHS;

export function Icon({
  name,
  size = 18,
  className = '',
}: {
  name: IconName;
  size?: number;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={name === 'more' ? 3 : 2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      <path d={PATHS[name]} />
    </svg>
  );
}

/** One accent hue per kind of thing on the canvas (see the design system). */
export const KIND = {
  root: {
    icon: 'flag',
    chip: 'bg-brand-50 text-brand-700',
    accent: 'text-brand-700',
    ring: 'hover:border-brand-700',
  },
  option: {
    icon: 'work',
    chip: 'bg-sky-tint text-on-sky-tint',
    accent: 'text-sky-accent',
    ring: 'hover:border-sky-accent',
  },
  factor: {
    icon: 'tune',
    chip: 'bg-teal-tint text-on-teal-tint',
    accent: 'text-teal-accent',
    ring: 'hover:border-teal-accent',
  },
  variable: {
    icon: 'data',
    chip: 'bg-amber-tint text-on-amber-tint',
    accent: 'text-amber-accent',
    ring: 'hover:border-amber-accent',
  },
  scenario: {
    icon: 'layers',
    chip: 'bg-violet-tint text-on-violet-tint',
    accent: 'text-violet-accent',
    ring: 'hover:border-violet-accent',
  },
  projection: {
    icon: 'trend',
    chip: 'bg-sky-tint text-on-sky-tint',
    accent: 'text-sky-accent',
    ring: 'hover:border-sky-accent',
  },
  compare: {
    icon: 'compare',
    chip: 'bg-slate-tint text-on-slate-tint',
    accent: 'text-slate-accent',
    ring: 'hover:border-slate-accent',
  },
  outcome: {
    icon: 'task',
    chip: 'bg-emerald-tint text-on-emerald-tint',
    accent: 'text-emerald-accent',
    ring: 'hover:border-emerald-accent',
  },
} as const satisfies Record<string, { icon: IconName; chip: string; accent: string; ring: string }>;
export type Kind = keyof typeof KIND;

export function KindChip({ kind, label }: { kind: Kind; label: string }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-sm px-2 py-0.5 text-[11px] font-semibold tracking-wide ${KIND[kind].chip}`}
    >
      <Icon name={KIND[kind].icon} size={13} />
      {label}
    </span>
  );
}
