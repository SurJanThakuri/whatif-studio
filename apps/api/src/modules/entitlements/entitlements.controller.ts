import { Controller, Get } from '@nestjs/common';
import type { EntitlementsDto } from '@whatif/contracts';
import { Auth, type AuthContext } from '../../common/auth.decorators';
import { EntitlementsService } from './entitlements.service';

@Controller('users/me')
export class EntitlementsController {
  constructor(private readonly ent: EntitlementsService) {}

  @Get('entitlements')
  get(@Auth() a: AuthContext): Promise<EntitlementsDto> {
    return this.ent.describe(a.userId);
  }
}
