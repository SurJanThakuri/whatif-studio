import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleDestroy {
  // Connects lazily on first query so the API can boot and report DB "down" via /health.
  async onModuleDestroy() {
    await this.$disconnect();
  }
}
