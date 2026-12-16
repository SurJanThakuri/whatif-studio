export const LOCALES: Array<[string, string]> = [
  ['en', 'English'],
  ['en-US', 'English (United States)'],
  ['en-GB', 'English (United Kingdom)'],
  ['en-IN', 'English (India)'],
  ['ne-NP', 'Nepali (Nepal)'],
  ['hi-IN', 'Hindi (India)'],
  ['de-DE', 'German (Germany)'],
  ['fr-FR', 'French (France)'],
  ['es-ES', 'Spanish (Spain)'],
  ['pt-BR', 'Portuguese (Brazil)'],
];

type IntlWithValues = typeof Intl & { supportedValuesOf?: (key: 'currency' | 'timeZone') => string[] };

export function currencyOptions(locale = 'en'): Array<[string, string]> {
  const codes = (Intl as IntlWithValues).supportedValuesOf?.('currency') ?? [
    'USD',
    'EUR',
    'GBP',
    'INR',
    'NPR',
  ];
  const names = new Intl.DisplayNames([locale], { type: 'currency' });
  return codes.map((c) => [c, `${c} — ${names.of(c) ?? c}`]);
}

export function timezoneOptions(): string[] {
  const zones = (Intl as IntlWithValues).supportedValuesOf?.('timeZone') ?? ['UTC'];
  return zones.includes('UTC') ? zones : ['UTC', ...zones];
}

export const browserTimezone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
