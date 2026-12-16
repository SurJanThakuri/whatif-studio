import { Inject, Injectable, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';
import type { UpdateProfileInput } from '@whatif/validation';
import { DomainException } from '../../common/http-exception.filter';
import { APP_ENV, type AppEnv } from '../../config/env';
import { AuditService } from '../../infrastructure/audit/audit.service';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { PasswordHasher } from '../auth/password-hasher';
import { SessionService } from '../auth/session.service';

const DAY_MS = 86_400_000;

@Injectable()
export class UsersService implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;

  constructor(
    private readonly prisma: PrismaService,
    private readonly hasher: PasswordHasher,
    private readonly sessions: SessionService,
    private readonly audit: AuditService,
    @Inject(APP_ENV) private readonly env: AppEnv,
  ) {}

  /** Every user query is scoped by the authenticated id and excludes soft-deleted accounts. */
  getActive(userId: string) {
    return this.prisma.user.findFirstOrThrow({ where: { id: userId, deletedAt: null } });
  }

  async updateProfile(userId: string, input: UpdateProfileInput) {
    const { completeOnboarding, ...fields } = input;
    const user = await this.prisma.user.update({
      where: { id: userId },
      data: { ...fields, ...(completeOnboarding ? { onboardingCompletedAt: new Date() } : {}) },
    });
    await this.audit.record({
      actorUserId: userId,
      resourceType: 'user',
      resourceId: userId,
      action: 'profile.updated',
      metadata: { fields: Object.keys(input) },
    });
    return user;
  }

  async changePassword(userId: string, sessionId: string, currentPassword: string, newPassword: string) {
    const user = await this.getActive(userId);
    if (!(await this.hasher.verify(currentPassword, user.passwordHash))) {
      throw new DomainException(403, 'INVALID_CREDENTIALS', 'Current password is incorrect.');
    }
    const passwordHash = await this.hasher.hash(newPassword);
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: userId }, data: { passwordHash } });
      await this.sessions.revokeAllForUser(userId, sessionId, tx);
      await this.audit.record(
        { actorUserId: userId, resourceType: 'user', resourceId: userId, action: 'password.changed' },
        tx,
      );
    });
  }

  /** Soft-deletes immediately (login blocked, all sessions revoked); purged after ACCOUNT_RETENTION_DAYS. */
  async requestDeletion(userId: string, password: string) {
    const user = await this.getActive(userId);
    if (!(await this.hasher.verify(password, user.passwordHash))) {
      throw new DomainException(403, 'INVALID_CREDENTIALS', 'Password is incorrect.');
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: userId }, data: { deletedAt: new Date() } });
      await this.sessions.revokeAllForUser(userId, undefined, tx);
      await this.audit.record(
        {
          actorUserId: userId,
          resourceType: 'user',
          resourceId: userId,
          action: 'account.deletion_requested',
        },
        tx,
      );
    });
  }

  /** Permanently removes accounts soft-deleted before the retention cutoff (cascades to owned data). */
  async purgeDeletedAccounts(now = new Date()): Promise<number> {
    const cutoff = new Date(now.getTime() - this.env.ACCOUNT_RETENTION_DAYS * DAY_MS);
    const doomed = await this.prisma.user.findMany({
      where: { deletedAt: { lte: cutoff } },
      select: { id: true },
    });
    for (const { id } of doomed) {
      await this.prisma.$transaction(async (tx) => {
        await tx.user.delete({ where: { id } });
        await this.audit.record(
          { actorUserId: null, resourceType: 'user', resourceId: id, action: 'account.purged' },
          tx,
        );
      });
    }
    return doomed.length;
  }

  onModuleInit() {
    if (this.env.NODE_ENV === 'test') return;
    this.timer = setInterval(() => void this.purgeDeletedAccounts().catch(() => undefined), 6 * 3_600_000);
    this.timer.unref();
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }
}
