import { Inject, Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { APP_ENV, type AppEnv } from '../../config/env';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { hashToken, newToken } from './tokens';

const DAY_MS = 86_400_000;
const TOUCH_INTERVAL_MS = 5 * 60_000;

@Injectable()
export class SessionService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(APP_ENV) private readonly env: AppEnv,
  ) {}

  async create(userId: string, tx?: Prisma.TransactionClient) {
    const token = newToken();
    const expiresAt = new Date(Date.now() + this.env.SESSION_TTL_DAYS * DAY_MS);
    const session = await (tx ?? this.prisma).session.create({
      data: { userId, tokenHash: hashToken(token), expiresAt },
    });
    return { token, expiresAt, sessionId: session.id };
  }

  /** Returns the live session for a cookie token, or null (unknown, expired, revoked, or account deleted). */
  async resolve(token: string) {
    const session = await this.prisma.session.findUnique({
      where: { tokenHash: hashToken(token) },
      include: { user: { select: { id: true, deletedAt: true } } },
    });
    const now = Date.now();
    if (!session || session.revokedAt || session.expiresAt.getTime() <= now || session.user.deletedAt)
      return null;
    if (now - session.lastUsedAt.getTime() > TOUCH_INTERVAL_MS) {
      await this.prisma.session.update({ where: { id: session.id }, data: { lastUsedAt: new Date(now) } });
    }
    return { sessionId: session.id, userId: session.userId };
  }

  revoke(sessionId: string) {
    return this.prisma.session.updateMany({
      where: { id: sessionId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  revokeAllForUser(userId: string, exceptSessionId?: string, tx?: Prisma.TransactionClient) {
    return (tx ?? this.prisma).session.updateMany({
      where: { userId, revokedAt: null, ...(exceptSessionId ? { id: { not: exceptSessionId } } : {}) },
      data: { revokedAt: new Date() },
    });
  }
}
