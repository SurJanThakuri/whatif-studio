import type { Request, Response } from 'express';

/** `__Host-` prefix (requires Secure, Path=/, no Domain) in production. */
export const sessionCookieName = (secure: boolean) => (secure ? '__Host-wi_session' : 'wi_session');

export function readCookie(req: Request, name: string): string | undefined {
  const header = req.headers.cookie;
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0 && part.slice(0, idx).trim() === name) {
      try {
        return decodeURIComponent(part.slice(idx + 1).trim());
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}

export function setSessionCookie(
  res: Response,
  name: string,
  token: string,
  expiresAt: Date,
  secure: boolean,
) {
  res.cookie(name, token, { httpOnly: true, secure, sameSite: 'lax', path: '/', expires: expiresAt });
}

export function clearSessionCookie(res: Response, name: string, secure: boolean) {
  res.clearCookie(name, { httpOnly: true, secure, sameSite: 'lax', path: '/' });
}
