import { Module } from '@nestjs/common';
import { SimulationsModule } from '../simulations/simulations.module';
import { ExportsController } from './exports.controller';
import { ExportsService } from './exports.service';

@Module({ imports: [SimulationsModule], controllers: [ExportsController], providers: [ExportsService] })
export class ExportsModule {}
