import { Body, Controller, HttpCode, Post, Res } from '@nestjs/common';
import type { Response } from 'express';
import type { AuthResponse, MessageResponse, RegisterPendingResponse } from '@whatif/contracts';
import {
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resetPasswordSchema,
  verifyEmailSchema,
  type ForgotPasswordInput,
  type LoginInput,
  type RegisterInput,
  type ResetPasswordInput,
} from '@whatif/validation';
import { Auth, AuthRateLimited, Public, type AuthContext } from '../../common/auth.decorators';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { AuthService, toUserDto } from './auth.service';
import { clearSessionCookie, sessionCookieName, setSessionCookie } from './cookies';

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  private issue(res: Response, session: { token: string; expiresAt: Date }) {
    const secure = this.auth.cookieSecure;
    setSessionCookie(res, sessionCookieName(secure), session.token, session.expiresAt, secure);
  }

  @Public()
  @AuthRateLimited()
  @Post('register')
  async register(
    @Body(new ZodValidationPipe(registerSchema)) body: RegisterInput,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponse | RegisterPendingResponse> {
    const result = await this.auth.register(body);
    if (result.kind === 'verification_required') {
      res.status(202);
      return {
        status: 'verification_required',
        message: 'Check your email to finish creating your account.',
      };
    }
    this.issue(res, result.session);
    return { user: toUserDto(result.user) };
  }

  @Public()
  @AuthRateLimited()
  @HttpCode(200)
  @Post('login')
  async login(
    @Body(new ZodValidationPipe(loginSchema)) body: LoginInput,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthResponse> {
    const { user, session } = await this.auth.login(body.email, body.password);
    this.issue(res, session);
    return { user: toUserDto(user) };
  }

  @HttpCode(204)
  @Post('logout')
  async logout(@Auth() auth: AuthContext, @Res({ passthrough: true }) res: Response) {
    await this.auth.logout(auth.sessionId, auth.userId);
    clearSessionCookie(res, sessionCookieName(this.auth.cookieSecure), this.auth.cookieSecure);
  }

  @HttpCode(200)
  @Post('refresh')
  async refresh(@Auth() auth: AuthContext, @Res({ passthrough: true }) res: Response): Promise<AuthResponse> {
    const { user, session } = await this.auth.refresh(auth.sessionId, auth.userId);
    this.issue(res, session);
    return { user: toUserDto(user) };
  }

  @Public()
  @AuthRateLimited()
  @HttpCode(202)
  @Post('forgot-password')
  async forgotPassword(
    @Body(new ZodValidationPipe(forgotPasswordSchema)) body: ForgotPasswordInput,
  ): Promise<MessageResponse> {
    await this.auth.requestPasswordReset(body.email);
    return { message: 'If an account exists for that email, a reset link has been sent.' };
  }

  @Public()
  @AuthRateLimited()
  @HttpCode(200)
  @Post('reset-password')
  async resetPassword(
    @Body(new ZodValidationPipe(resetPasswordSchema)) body: ResetPasswordInput,
  ): Promise<MessageResponse> {
    await this.auth.resetPassword(body.token, body.password);
    return { message: 'Password updated. Please sign in.' };
  }

  @Public()
  @AuthRateLimited()
  @HttpCode(200)
  @Post('verify-email')
  async verifyEmail(
    @Body(new ZodValidationPipe(verifyEmailSchema)) body: { token: string },
  ): Promise<MessageResponse> {
    await this.auth.verifyEmail(body.token);
    return { message: 'Email confirmed.' };
  }

  @AuthRateLimited()
  @HttpCode(202)
  @Post('resend-verification')
  async resend(@Auth() auth: AuthContext): Promise<MessageResponse> {
    await this.auth.resendVerification(auth.userId);
    return { message: 'If your email is not yet confirmed, a new link has been sent.' };
  }
}
