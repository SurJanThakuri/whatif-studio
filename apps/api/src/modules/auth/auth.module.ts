import { Global, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { UsersController } from '../users/users.controller';
import { UsersService } from '../users/users.service';
import { AuthController } from './auth.controller';
import { AuthRateLimitGuard, CsrfGuard, SessionGuard } from './auth.guards';
import { AuthService } from './auth.service';
import { PasswordHasher } from './password-hasher';
import { SessionService } from './session.service';

@Global()
@Module({
  controllers: [AuthController, UsersController],
  providers: [
    AuthService,
    UsersService,
    SessionService,
    PasswordHasher,
    // Guard order: CSRF origin check → rate limit → session (default deny).
    { provide: APP_GUARD, useClass: CsrfGuard },
    { provide: APP_GUARD, useClass: AuthRateLimitGuard },
    { provide: APP_GUARD, useClass: SessionGuard },
  ],
  exports: [SessionService, PasswordHasher, UsersService],
})
export class AuthModule {}
