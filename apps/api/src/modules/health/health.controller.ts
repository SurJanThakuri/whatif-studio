import { Controller, Get, HttpStatus, Res } from '@nestjs/common';
import type { Response } from 'express';
import type { HealthResponse } from '@whatif/contracts';
import { Public } from '../../common/auth.decorators';
import { HealthService } from './health.service';

@Public()
@Controller('health')
export class HealthController {
  constructor(private readonly health: HealthService) {}

  /** Liveness: the process is up. Does not touch the database. */
  @Get('live')
  live() {
    return { status: 'ok' as const };
  }

  /** Readiness: app and database reported separately; 503 when the database is down. */
  @Get()
  async ready(@Res({ passthrough: true }) res: Response): Promise<HealthResponse> {
    const result = await this.health.check();
    if (result.database.status === 'down') res.status(HttpStatus.SERVICE_UNAVAILABLE);
    return result;
  }
}
