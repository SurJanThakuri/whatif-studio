import {
  Body,
  Controller,
  Delete,
  Get,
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
  VariablesResponse,
} from '@whatif/contracts';
import {
  createVariableSchema,
  putAssumptionsSchema,
  updateVariableSchema,
  type CreateVariableInput,
  type PutAssumptionsInput,
  type UpdateVariableInput,
} from '@whatif/validation';
import { z } from 'zod';
import { Auth, type AuthContext } from '../../common/auth.decorators';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { InputsService } from './inputs.service';

const uuid = () => new ParseUUIDPipe({ version: '4' });
const currencyBody = z
  .object({ currencyCode: z.string().regex(/^[A-Z]{3}$/, 'Use a 3-letter currency code') })
  .strict();

@Controller('decisions/:id')
export class InputsController {
  constructor(private readonly inputs: InputsService) {}

  @Get('variables')
  variables(@Auth() a: AuthContext, @Param('id', uuid()) id: string): Promise<VariablesResponse> {
    return this.inputs.listVariables(a.userId, id);
  }

  @Post('variables')
  createVariable(
    @Auth() a: AuthContext,
    @Param('id', uuid()) id: string,
    @Body(new ZodValidationPipe(createVariableSchema)) b: CreateVariableInput,
  ): Promise<VariablesResponse> {
    return this.inputs.createVariable(a.userId, id, b);
  }

  @Post('currency')
  currency(
    @Auth() a: AuthContext,
    @Param('id', uuid()) id: string,
    @Body(new ZodValidationPipe(currencyBody)) b: { currencyCode: string },
  ): Promise<VariablesResponse> {
    return this.inputs.setCurrency(a.userId, id, b.currencyCode);
  }

  @Patch('variables/:variableId')
  updateVariable(
    @Auth() a: AuthContext,
    @Param('id', uuid()) id: string,
    @Param('variableId', uuid()) variableId: string,
    @Body(new ZodValidationPipe(updateVariableSchema)) b: UpdateVariableInput,
  ): Promise<VariablesResponse> {
    return this.inputs.updateVariable(a.userId, id, variableId, b);
  }

  @Delete('variables/:variableId')
  archiveVariable(
    @Auth() a: AuthContext,
    @Param('id', uuid()) id: string,
    @Param('variableId', uuid()) variableId: string,
  ): Promise<VariablesResponse> {
    return this.inputs.archiveVariable(a.userId, id, variableId);
  }

  @Get('assumptions')
  assumptions(@Auth() a: AuthContext, @Param('id', uuid()) id: string): Promise<AssumptionsResponse> {
    return this.inputs.listAssumptions(a.userId, id);
  }

  @Put('assumptions')
  putAssumptions(
    @Auth() a: AuthContext,
    @Param('id', uuid()) id: string,
    @Body(new ZodValidationPipe(putAssumptionsSchema)) b: PutAssumptionsInput,
  ): Promise<AssumptionsWriteResponse> {
    return this.inputs.putAssumptions(a.userId, id, b);
  }

  @Delete('assumptions/:assumptionId')
  deleteAssumption(
    @Auth() a: AuthContext,
    @Param('id', uuid()) id: string,
    @Param('assumptionId', uuid()) assumptionId: string,
    @Query('version', ParseIntPipe) version: number,
  ): Promise<AssumptionsWriteResponse> {
    return this.inputs.deleteAssumption(a.userId, id, assumptionId, version);
  }

  @Get('readiness')
  readiness(@Auth() a: AuthContext, @Param('id', uuid()) id: string): Promise<ReadinessDto> {
    return this.inputs.readiness(a.userId, id);
  }
}
