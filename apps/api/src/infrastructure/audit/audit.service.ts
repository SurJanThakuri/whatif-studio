import { Injectable } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

interface AuditInput {
  actorUserId: string | null;
  resourceType: string;
  resourceId?: string;
  action: string;
  metadata?: Prisma.InputJsonObject;
}

/** Records lifecycle/security events. Never pass secrets, emails or free-text user content. */
@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  record(event: AuditInput, tx?: Prisma.TransactionClient) {
    return (tx ?? this.prisma).auditEvent.create({
      data: {
        actorUserId: event.actorUserId,
        resourceType: event.resourceType,
        resourceId: event.resourceId,
        action: event.action,
        metadata: event.metadata ?? {},
      },
    });
  }
}
