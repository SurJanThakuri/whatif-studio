/**
 * Who runs this deployment. Set at build time in the root .env (only VITE_-prefixed values reach the
 * browser). When unset, the pages say so plainly instead of inventing a contact.
 */
export const LEGAL_VERSION = '2026-12-17';

const clean = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);

export const operator = {
  name: clean(import.meta.env.VITE_OPERATOR_NAME),
  supportEmail: clean(import.meta.env.VITE_SUPPORT_EMAIL),
};

export const mailto = (subject: string) =>
  operator.supportEmail ? `mailto:${operator.supportEmail}?subject=${encodeURIComponent(subject)}` : null;
