import { createHash, randomBytes } from 'node:crypto';

/** Opaque 256-bit token for cookies / emailed links. Only its hash is persisted. */
export function newToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
