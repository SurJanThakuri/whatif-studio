import { Module } from '@nestjs/common';
import { InputsModule } from '../inputs/inputs.module';
import { ScenariosController } from './scenarios.controller';
import { ScenariosService } from './scenarios.service';

@Module({ imports: [InputsModule], controllers: [ScenariosController], providers: [ScenariosService] })
export class ScenariosModule {}
