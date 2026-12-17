import { Module } from '@nestjs/common';
import { APP_ENV, type AppEnv } from '../../config/env';
import { DecisionsModule } from '../decisions/decisions.module';
import { SimulationsModule } from '../simulations/simulations.module';
import { AiController } from './ai.controller';
import { AiService } from './ai.service';
import { AI_PROVIDER, DisabledAiProvider, OpenAiCompatibleProvider, type AiProvider } from './ai.provider';

@Module({
  imports: [DecisionsModule, SimulationsModule],
  controllers: [AiController],
  providers: [
    AiService,
    {
      provide: AI_PROVIDER,
      inject: [APP_ENV],
      useFactory: (env: AppEnv): AiProvider =>
        env.AI_ENABLED && env.AI_PROVIDER_BASE_URL && env.AI_PROVIDER_MODEL
          ? new OpenAiCompatibleProvider({
              baseUrl: env.AI_PROVIDER_BASE_URL,
              model: env.AI_PROVIDER_MODEL,
              apiKey: env.AI_PROVIDER_API_KEY,
            })
          : new DisabledAiProvider(),
    },
  ],
})
export class AiModule {}
