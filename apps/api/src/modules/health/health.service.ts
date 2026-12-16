import { Injectable } from '@nestjs/common';
import type { HealthResponse } from '@whatif/contracts';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';

const APP_VERSION = '0.1.0';

@Injectable()
export class HealthService {
  constructor(private readonly prisma: PrismaService) {}

  async check(): Promise<HealthResponse> {
    const databaseUp = await this.pingDatabase();
    return {
      status: databaseUp ? 'ok' : 'degraded',
      app: { status: 'up', version: APP_VERSION, uptimeSeconds: Math.floor(process.uptime()) },
      database: { status: databaseUp ? 'up' : 'down' },
      timestamp: new Date().toISOString(),
    };
  }

  private async pingDatabase(): Promise<boolean> {
    try {
      await Promise.race([
        this.prisma.$queryRaw`SELECT 1`,
        new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 2000)),
      ]);
      return true;
    } catch {
      return false;
    }
  }
}
