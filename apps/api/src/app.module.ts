import { type DynamicModule, Global, Module } from '@nestjs/common';
import { APP_ENV, type AppEnv } from './config/env';
import { EntitlementsModule } from './modules/entitlements/entitlements.module';
import { ExportsModule } from './modules/exports/exports.module';
import { AnalyticsModule } from './modules/analytics/analytics.module';
import { AiModule } from './modules/ai/ai.module';
import { AuditModule } from './infrastructure/audit/audit.module';
import { EmailModule } from './infrastructure/email/email.module';
import { PrismaModule } from './infrastructure/prisma/prisma.module';
import { AuthModule } from './modules/auth/auth.module';
import { DecisionsModule } from './modules/decisions/decisions.module';
import { InputsModule } from './modules/inputs/inputs.module';
import { JournalModule } from './modules/journal/journal.module';
import { ScenariosModule } from './modules/scenarios/scenarios.module';
import { SimulationsModule } from './modules/simulations/simulations.module';
import { TemplatesModule } from './modules/templates/templates.module';
import { HealthModule } from './modules/health/health.module';

@Global()
@Module({})
export class AppModule {
  static forRoot(env: AppEnv): DynamicModule {
    return {
      module: AppModule,
      imports: [
        PrismaModule,
        AuditModule,
        EmailModule,
        AuthModule,
        DecisionsModule,
        InputsModule,
        SimulationsModule,
        ScenariosModule,
        JournalModule,
        TemplatesModule,
        AiModule,
        EntitlementsModule,
        ExportsModule,
        AnalyticsModule,
        HealthModule,
      ],
      providers: [{ provide: APP_ENV, useValue: env }],
      exports: [APP_ENV],
    };
  }
}
