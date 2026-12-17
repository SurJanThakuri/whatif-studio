import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ComputeThrottleGuard, PlaygroundThrottleGuard } from '../../common/compute-throttle.guard';
import type {
  PlaygroundDto,
  ResultsStateDto,
  SensitivityOptionsDto,
  SensitivityResponseDto,
  SimulationRunDto,
  SnapshotDto,
  SnapshotListDto,
} from '@whatif/contracts';
import {
  playgroundSchema,
  sensitivitySchema,
  type PlaygroundInput,
  type SensitivityInput,
} from '@whatif/validation';
import { z } from 'zod';
import { Auth, type AuthContext } from '../../common/auth.decorators';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { SimulationsService } from './simulations.service';

const uuid = () => new ParseUUIDPipe({ version: '4' });
const listQuery = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  runId: z.string().uuid().optional(),
});
type ListQuery = z.infer<typeof listQuery>;

@Controller('decisions/:id')
export class SimulationsController {
  constructor(private readonly sims: SimulationsService) {}

  /** Runs the decision's models and stores immutable snapshots. Recalculating always creates new snapshots. */
  @UseGuards(ComputeThrottleGuard)
  @HttpCode(201)
  @Post('simulations')
  run(@Auth() a: AuthContext, @Param('id', uuid()) id: string): Promise<SimulationRunDto> {
    return this.sims.simulate(a.userId, id);
  }

  /** Latest successful calculation of the baseline and whether it is out of date. */
  @Get('results')
  results(@Auth() a: AuthContext, @Param('id', uuid()) id: string): Promise<ResultsStateDto> {
    return this.sims.results(a.userId, id, null);
  }

  @UseGuards(ComputeThrottleGuard)
  @HttpCode(201)
  @Post('scenarios/:scenarioId/simulations')
  runScenario(
    @Auth() a: AuthContext,
    @Param('id', uuid()) id: string,
    @Param('scenarioId', uuid()) scenarioId: string,
  ): Promise<SimulationRunDto> {
    return this.sims.simulate(a.userId, id, scenarioId);
  }

  @Get('scenarios/:scenarioId/results')
  scenarioResults(
    @Auth() a: AuthContext,
    @Param('id', uuid()) id: string,
    @Param('scenarioId', uuid()) scenarioId: string,
  ): Promise<ResultsStateDto> {
    return this.sims.results(a.userId, id, scenarioId);
  }

  @Get('scenarios/:scenarioId/snapshots')
  scenarioSnapshots(
    @Auth() a: AuthContext,
    @Param('id', uuid()) id: string,
    @Param('scenarioId', uuid()) scenarioId: string,
    @Query(new ZodValidationPipe(listQuery)) q: ListQuery,
  ): Promise<SnapshotListDto> {
    return this.sims.list(a.userId, id, q.limit, q.runId, scenarioId);
  }

  @Get('sensitivity/options')
  sensitivityOptions(
    @Auth() a: AuthContext,
    @Param('id', uuid()) id: string,
    @Query(new ZodValidationPipe(z.object({ scenarioId: z.string().uuid().optional() }).strict()))
    q: { scenarioId?: string },
  ): Promise<SensitivityOptionsDto> {
    return this.sims.sensitivityOptions(a.userId, id, q.scenarioId ?? null);
  }

  /** Read-only what-if calculation of every option with changed values; nothing is stored. */
  @UseGuards(PlaygroundThrottleGuard)
  @HttpCode(200)
  @Post('playground')
  playground(
    @Auth() a: AuthContext,
    @Param('id', uuid()) id: string,
    @Body(new ZodValidationPipe(playgroundSchema)) b: PlaygroundInput,
  ): Promise<PlaygroundDto> {
    return this.sims.playground(a.userId, id, b);
  }

  @UseGuards(ComputeThrottleGuard)
  @HttpCode(200)
  @Post('sensitivity')
  sensitivity(
    @Auth() a: AuthContext,
    @Param('id', uuid()) id: string,
    @Body(new ZodValidationPipe(sensitivitySchema)) b: SensitivityInput,
  ): Promise<SensitivityResponseDto> {
    return this.sims.sensitivity(a.userId, id, b);
  }

  @Get('snapshots')
  list(
    @Auth() a: AuthContext,
    @Param('id', uuid()) id: string,
    @Query(new ZodValidationPipe(listQuery)) q: ListQuery,
  ): Promise<SnapshotListDto> {
    return this.sims.list(a.userId, id, q.limit, q.runId);
  }

  @Get('snapshots/:snapshotId')
  get(
    @Auth() a: AuthContext,
    @Param('id', uuid()) id: string,
    @Param('snapshotId', uuid()) snapshotId: string,
  ): Promise<SnapshotDto> {
    return this.sims.get(a.userId, id, snapshotId);
  }
}
