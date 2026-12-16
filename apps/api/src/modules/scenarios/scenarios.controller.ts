import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import type {
  AssumptionsResponse,
  AssumptionsWriteResponse,
  ReadinessDto,
  ResetResultDto,
  ScenarioListDto,
  ScenarioResponse,
} from '@whatif/contracts';
import {
  createScenarioSchema,
  duplicateScenarioSchema,
  putAssumptionsSchema,
  resetScenarioSchema,
  scenarioVersionSchema,
  updateScenarioSchema,
  type CreateScenarioInput,
  type DuplicateScenarioInput,
  type PutAssumptionsInput,
  type ResetScenarioInput,
  type ScenarioVersionInput,
  type UpdateScenarioInput,
} from '@whatif/validation';
import { Auth, type AuthContext } from '../../common/auth.decorators';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { InputsService } from '../inputs/inputs.service';
import { ScenariosService } from './scenarios.service';

const uuid = () => new ParseUUIDPipe({ version: '4' });

@Controller('decisions/:id/scenarios')
export class ScenariosController {
  constructor(
    private readonly scenarios: ScenariosService,
    private readonly inputs: InputsService,
  ) {}

  @Get()
  list(@Auth() a: AuthContext, @Param('id', uuid()) id: string): Promise<ScenarioListDto> {
    return this.scenarios.list(a.userId, id);
  }

  @HttpCode(201)
  @Post()
  create(
    @Auth() a: AuthContext,
    @Param('id', uuid()) id: string,
    @Body(new ZodValidationPipe(createScenarioSchema)) b: CreateScenarioInput,
  ): Promise<ScenarioResponse> {
    return this.scenarios.create(a.userId, id, b);
  }

  @Get(':sid')
  get(
    @Auth() a: AuthContext,
    @Param('id', uuid()) id: string,
    @Param('sid', uuid()) sid: string,
  ): Promise<ScenarioResponse> {
    return this.scenarios.get(a.userId, id, sid);
  }

  @Patch(':sid')
  update(
    @Auth() a: AuthContext,
    @Param('id', uuid()) id: string,
    @Param('sid', uuid()) sid: string,
    @Body(new ZodValidationPipe(updateScenarioSchema)) b: UpdateScenarioInput,
  ): Promise<ScenarioResponse> {
    return this.scenarios.update(a.userId, id, sid, b);
  }

  @HttpCode(201)
  @Post(':sid/duplicate')
  duplicate(
    @Auth() a: AuthContext,
    @Param('id', uuid()) id: string,
    @Param('sid', uuid()) sid: string,
    @Body(new ZodValidationPipe(duplicateScenarioSchema)) b: DuplicateScenarioInput,
  ): Promise<ScenarioResponse> {
    return this.scenarios.duplicate(a.userId, id, sid, b);
  }

  @HttpCode(200)
  @Post(':sid/reset')
  reset(
    @Auth() a: AuthContext,
    @Param('id', uuid()) id: string,
    @Param('sid', uuid()) sid: string,
    @Body(new ZodValidationPipe(resetScenarioSchema)) b: ResetScenarioInput,
  ): Promise<ResetResultDto> {
    return this.scenarios.reset(a.userId, id, sid, b);
  }

  @HttpCode(200)
  @Post(':sid/archive')
  archive(
    @Auth() a: AuthContext,
    @Param('id', uuid()) id: string,
    @Param('sid', uuid()) sid: string,
    @Body(new ZodValidationPipe(scenarioVersionSchema)) b: ScenarioVersionInput,
  ): Promise<ScenarioResponse> {
    return this.scenarios.archive(a.userId, id, sid, b.version);
  }

  @HttpCode(200)
  @Post(':sid/restore')
  restore(
    @Auth() a: AuthContext,
    @Param('id', uuid()) id: string,
    @Param('sid', uuid()) sid: string,
    @Body(new ZodValidationPipe(scenarioVersionSchema)) b: ScenarioVersionInput,
  ): Promise<ScenarioResponse> {
    return this.scenarios.restore(a.userId, id, sid, b.version);
  }

  @HttpCode(204)
  @Delete(':sid')
  remove(
    @Auth() a: AuthContext,
    @Param('id', uuid()) id: string,
    @Param('sid', uuid()) sid: string,
    @Query('version', ParseIntPipe) version: number,
  ): Promise<void> {
    return this.scenarios.remove(a.userId, id, sid, version);
  }

  // ----- a scenario's values: baseline plus this scenario's overrides -----

  @Get(':sid/assumptions')
  assumptions(
    @Auth() a: AuthContext,
    @Param('id', uuid()) id: string,
    @Param('sid', uuid()) sid: string,
  ): Promise<AssumptionsResponse> {
    return this.inputs.listAssumptions(a.userId, id, sid);
  }

  @Put(':sid/assumptions')
  putAssumptions(
    @Auth() a: AuthContext,
    @Param('id', uuid()) id: string,
    @Param('sid', uuid()) sid: string,
    @Body(new ZodValidationPipe(putAssumptionsSchema)) b: PutAssumptionsInput,
  ): Promise<AssumptionsWriteResponse> {
    return this.inputs.putAssumptions(a.userId, id, b, sid);
  }

  /** Reverts one value to what the baseline says. */
  @Delete(':sid/assumptions/:assumptionId')
  revert(
    @Auth() a: AuthContext,
    @Param('id', uuid()) id: string,
    @Param('sid', uuid()) sid: string,
    @Param('assumptionId', uuid()) assumptionId: string,
    @Query('version', ParseIntPipe) version: number,
  ): Promise<AssumptionsWriteResponse> {
    return this.inputs.deleteAssumption(a.userId, id, assumptionId, version, sid);
  }

  @Get(':sid/readiness')
  readiness(
    @Auth() a: AuthContext,
    @Param('id', uuid()) id: string,
    @Param('sid', uuid()) sid: string,
  ): Promise<ReadinessDto> {
    return this.inputs.readiness(a.userId, id, sid);
  }
}
