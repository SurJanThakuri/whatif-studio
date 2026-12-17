import { Global, Module } from '@nestjs/common';
import { BillingService } from './billing.service';
import { EntitlementsController } from './entitlements.controller';
import { EntitlementsService } from './entitlements.service';

@Global()
@Module({
  controllers: [EntitlementsController],
  providers: [EntitlementsService, BillingService],
  exports: [EntitlementsService, BillingService],
})
export class EntitlementsModule {}
