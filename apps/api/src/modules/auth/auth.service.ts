import { Inject, Injectable } from '@nestjs/common';
import { Prisma, type User } from '@prisma/client';
import type { UserDto } from '@whatif/contracts';
import type { RegisterInput } from '@whatif/validation';
import { DomainException } from '../../common/http-exception.filter';
import { APP_ENV, type AppEnv } from '../../config/env';
import { AuditService } from '../../infrastructure/audit/audit.service';
import { EmailService } from '../../infrastructure/email/email.service';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { PasswordHasher } from './password-hasher';
import { SessionService } from './session.service';
import { hashToken, newToken } from './tokens';

const HOUR_MS = 3_600_000;
const RESET_TTL_MS = HOUR_MS;
const VERIFY_TTL_MS = 24 * HOUR_MS;

export const toUserDto = (u: User): UserDto => ({
  id: u.id,
  email: u.email,
  displayName: u.displayName,
  locale: u.locale,
  timezone: u.timezone,
  preferredCurrency: u.preferredCurrency,
  emailVerified: u.emailVerifiedAt !== null,
  aiAssistanceEnabled: u.aiAssistanceEnabled,
  onboardingCompleted: u.onboardingCompletedAt !== null,
  createdAt: u.createdAt.toISOString(),
});

const invalidToken = (what: string) =>
  new DomainException(400, 'INVALID_OR_EXPIRED_TOKEN', `This ${what} link is invalid or has expired.`);

@Injectable()
export class AuthService {
  private dummyHash?: Promise<string>;

  constructor(
    private readonly prisma: PrismaService,
    private readonly hasher: PasswordHasher,
    private readonly sessions: SessionService,
    private readonly audit: AuditService,
    private readonly email: EmailService,
    @Inject(APP_ENV) private readonly env: AppEnv,
  ) {}

  async register(input: RegisterInput) {
    const passwordHash = await this.hasher.hash(input.password);
    try {
      const { user, session } = await this.prisma.$transaction(async (tx) => {
        const created = await tx.user.create({
          data: { email: input.email, passwordHash, displayName: input.displayName ?? null },
        });
        const s = await this.sessions.create(created.id, tx);
        await this.audit.record(
          {
            actorUserId: created.id,
            resourceType: 'user',
            resourceId: created.id,
            action: 'account.registered',
          },
          tx,
        );
        return { user: created, session: s };
      });
      await this.sendVerification(user);
      return { user, session };
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new DomainException(409, 'EMAIL_IN_USE', 'An account with this email already exists.');
      }
      throw e;
    }
  }

  async login(email: string, password: string) {
    const user = await this.prisma.user.findUnique({ where: { email } });
    // Always run a hash verification so timing does not reveal whether the account exists.
    this.dummyHash ??= this.hasher.hash('dummy-password-for-timing');
    const ok = await this.hasher.verify(password, user ? user.passwordHash : await this.dummyHash);
    if (!user || user.deletedAt || !ok) {
      await this.audit.record({
        actorUserId: user?.id ?? null,
        resourceType: 'user',
        resourceId: user?.id,
        action: 'login.failed',
      });
      throw new DomainException(401, 'INVALID_CREDENTIALS', 'Email or password is incorrect.');
    }
    const session = await this.sessions.create(user.id);
    await this.audit.record({
      actorUserId: user.id,
      resourceType: 'user',
      resourceId: user.id,
      action: 'login.succeeded',
    });
    return { user, session };
  }

  async logout(sessionId: string, userId: string) {
    await this.sessions.revoke(sessionId);
    await this.audit.record({
      actorUserId: userId,
      resourceType: 'session',
      resourceId: sessionId,
      action: 'logout',
    });
  }

  /** Rotates the session token (old one is revoked) and extends the expiry. */
  async refresh(sessionId: string, userId: string) {
    const session = await this.prisma.$transaction(async (tx) => {
      await tx.session.update({ where: { id: sessionId }, data: { revokedAt: new Date() } });
      return this.sessions.create(userId, tx);
    });
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    return { user, session };
  }

  /** Always resolves; callers return a generic response so existence is never revealed. */
  async requestPasswordReset(email: string) {
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (!user || user.deletedAt) return;
    const token = newToken();
    await this.prisma.passwordResetToken.create({
      data: { userId: user.id, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + RESET_TTL_MS) },
    });
    await this.audit.record({
      actorUserId: user.id,
      resourceType: 'user',
      resourceId: user.id,
      action: 'password.reset_requested',
    });
    try {
      await this.email.send(this.email.passwordResetEmail(user.email, token));
    } catch {
      // Email provider unavailable: stay silent to the caller; the user can request again.
    }
  }

  async resetPassword(token: string, newPassword: string) {
    const record = await this.prisma.passwordResetToken.findUnique({
      where: { tokenHash: hashToken(token) },
      include: { user: true },
    });
    if (!record || record.usedAt || record.expiresAt.getTime() <= Date.now() || record.user.deletedAt) {
      throw invalidToken('reset');
    }
    const passwordHash = await this.hasher.hash(newPassword);
    await this.prisma.$transaction(async (tx) => {
      // Conditional update makes the token strictly single-use even under concurrent requests.
      const claimed = await tx.passwordResetToken.updateMany({
        where: { id: record.id, usedAt: null },
        data: { usedAt: new Date() },
      });
      if (claimed.count !== 1) throw invalidToken('reset');
      await tx.user.update({ where: { id: record.userId }, data: { passwordHash } });
      await this.sessions.revokeAllForUser(record.userId, undefined, tx);
      await this.audit.record(
        {
          actorUserId: record.userId,
          resourceType: 'user',
          resourceId: record.userId,
          action: 'password.reset_completed',
        },
        tx,
      );
    });
  }

  async sendVerification(user: Pick<User, 'id' | 'email'>) {
    const token = newToken();
    await this.prisma.emailVerificationToken.create({
      data: { userId: user.id, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + VERIFY_TTL_MS) },
    });
    try {
      await this.email.send(this.email.verificationEmail(user.email, token));
    } catch {
      // Non-fatal: verification can be re-requested; account use is not gated on it in the MVP.
    }
  }

  async verifyEmail(token: string) {
    const record = await this.prisma.emailVerificationToken.findUnique({
      where: { tokenHash: hashToken(token) },
    });
    if (!record || record.usedAt || record.expiresAt.getTime() <= Date.now())
      throw invalidToken('verification');
    await this.prisma.$transaction([
      this.prisma.emailVerificationToken.update({ where: { id: record.id }, data: { usedAt: new Date() } }),
      this.prisma.user.update({ where: { id: record.userId }, data: { emailVerifiedAt: new Date() } }),
    ]);
  }

  async resendVerification(userId: string) {
    const user = await this.prisma.user.findFirstOrThrow({ where: { id: userId, deletedAt: null } });
    if (user.emailVerifiedAt) return;
    await this.sendVerification(user);
  }

  get cookieSecure() {
    return this.env.NODE_ENV === 'production';
  }
}
