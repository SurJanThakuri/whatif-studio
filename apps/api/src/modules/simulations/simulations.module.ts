import { ComputeThrottleGuard, PlaygroundThrottleGuard } from '../../common/compute-throttle.guard';
import { Module } from '@nestjs/common';
import { InputsModule } from '../inputs/inputs.module';
import { SimulationsController } from './simulations.controller';
import { SimulationsService } from './simulations.service';

@Module({
  imports: [InputsModule],
  controllers: [SimulationsController],
  providers: [SimulationsService, ComputeThrottleGuard, PlaygroundThrottleGuard],
  exports: [SimulationsService],
})
export class SimulationsModule {}
