import { Body, Controller, Delete, Get, HttpCode, Patch, Post } from '@nestjs/common';
import type { AuthResponse } from '@whatif/contracts';
import {
  changePasswordSchema,
  deleteAccountSchema,
  updateProfileSchema,
  type ChangePasswordInput,
  type DeleteAccountInput,
  type UpdateProfileInput,
} from '@whatif/validation';
import { Auth, AuthRateLimited, type AuthContext } from '../../common/auth.decorators';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { toUserDto } from '../auth/auth.service';
import { UsersService } from './users.service';

@Controller('users/me')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  async me(@Auth() auth: AuthContext): Promise<AuthResponse> {
    return { user: toUserDto(await this.users.getActive(auth.userId)) };
  }

  @Patch()
  async update(
    @Auth() auth: AuthContext,
    @Body(new ZodValidationPipe(updateProfileSchema)) body: UpdateProfileInput,
  ): Promise<AuthResponse> {
    return { user: toUserDto(await this.users.updateProfile(auth.userId, body)) };
  }

  @AuthRateLimited()
  @HttpCode(204)
  @Post('password')
  async changePassword(
    @Auth() auth: AuthContext,
    @Body(new ZodValidationPipe(changePasswordSchema)) body: ChangePasswordInput,
  ) {
    await this.users.changePassword(auth.userId, auth.sessionId, body.currentPassword, body.newPassword);
  }

  @AuthRateLimited()
  @HttpCode(204)
  @Delete()
  async remove(
    @Auth() auth: AuthContext,
    @Body(new ZodValidationPipe(deleteAccountSchema)) body: DeleteAccountInput,
  ) {
    await this.users.requestDeletion(auth.userId, body.password);
  }
}
