import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import type { DecisionDto, DecisionSummaryDto, Page } from '@whatif/contracts';
import {
  createDecisionSchema,
  createFactorSchema,
  createOptionSchema,
  listDecisionsQuerySchema,
  reorderSchema,
  updateDecisionSchema,
  updateFactorSchema,
  updateOptionSchema,
  type CreateDecisionInput,
  type CreateFactorInput,
  type CreateOptionInput,
  type ListDecisionsQuery,
  type ReorderInput,
  type UpdateDecisionInput,
  type UpdateFactorInput,
  type UpdateOptionInput,
} from '@whatif/validation';
import { Auth, type AuthContext } from '../../common/auth.decorators';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { DecisionsService } from './decisions.service';

const uuid = () => new ParseUUIDPipe({ version: '4' });

@Controller('decisions')
export class DecisionsController {
  constructor(private readonly decisions: DecisionsService) {}

  @Get()
  list(
    @Auth() a: AuthContext,
    @Query(new ZodValidationPipe(listDecisionsQuerySchema)) q: ListDecisionsQuery,
  ): Promise<Page<DecisionSummaryDto>> {
    return this.decisions.list(a.userId, q);
  }

  @Post()
  create(
    @Auth() a: AuthContext,
    @Body(new ZodValidationPipe(createDecisionSchema)) b: CreateDecisionInput,
  ): Promise<DecisionDto> {
    return this.decisions.create(a.userId, b);
  }

  @Get(':id')
  get(@Auth() a: AuthContext, @Param('id', uuid()) id: string): Promise<DecisionDto> {
    return this.decisions.get(a.userId, id);
  }

  @Patch(':id')
  update(
    @Auth() a: AuthContext,
    @Param('id', uuid()) id: string,
    @Body(new ZodValidationPipe(updateDecisionSchema)) b: UpdateDecisionInput,
  ): Promise<DecisionDto> {
    return this.decisions.update(a.userId, id, b);
  }

  @HttpCode(200)
  @Post(':id/activate')
  activate(@Auth() a: AuthContext, @Param('id', uuid()) id: string): Promise<DecisionDto> {
    return this.decisions.activate(a.userId, id);
  }

  @HttpCode(200)
  @Post(':id/archive')
  archive(@Auth() a: AuthContext, @Param('id', uuid()) id: string): Promise<DecisionDto> {
    return this.decisions.archive(a.userId, id);
  }

  @HttpCode(200)
  @Post(':id/restore')
  restore(@Auth() a: AuthContext, @Param('id', uuid()) id: string): Promise<DecisionDto> {
    return this.decisions.restore(a.userId, id);
  }

  @HttpCode(204)
  @Delete(':id')
  async remove(@Auth() a: AuthContext, @Param('id', uuid()) id: string) {
    await this.decisions.remove(a.userId, id);
  }

  // ----- options -----

  @Post(':id/options')
  addOption(
    @Auth() a: AuthContext,
    @Param('id', uuid()) id: string,
    @Body(new ZodValidationPipe(createOptionSchema)) b: CreateOptionInput,
  ) {
    return this.decisions.addOption(a.userId, id, b);
  }

  @HttpCode(200)
  @Post(':id/options/reorder')
  reorderOptions(
    @Auth() a: AuthContext,
    @Param('id', uuid()) id: string,
    @Body(new ZodValidationPipe(reorderSchema)) b: ReorderInput,
  ) {
    return this.decisions.reorderOptions(a.userId, id, b.ids);
  }

  @Patch(':id/options/:optionId')
  updateOption(
    @Auth() a: AuthContext,
    @Param('id', uuid()) id: string,
    @Param('optionId', uuid()) optionId: string,
    @Body(new ZodValidationPipe(updateOptionSchema)) b: UpdateOptionInput,
  ) {
    return this.decisions.updateOption(a.userId, id, optionId, b);
  }

  @Delete(':id/options/:optionId')
  archiveOption(
    @Auth() a: AuthContext,
    @Param('id', uuid()) id: string,
    @Param('optionId', uuid()) optionId: string,
  ) {
    return this.decisions.archiveOption(a.userId, id, optionId);
  }

  // ----- factors -----

  @Post(':id/factors')
  addFactor(
    @Auth() a: AuthContext,
    @Param('id', uuid()) id: string,
    @Body(new ZodValidationPipe(createFactorSchema)) b: CreateFactorInput,
  ) {
    return this.decisions.addFactor(a.userId, id, b);
  }

  @HttpCode(200)
  @Post(':id/factors/reorder')
  reorderFactors(
    @Auth() a: AuthContext,
    @Param('id', uuid()) id: string,
    @Body(new ZodValidationPipe(reorderSchema)) b: ReorderInput,
  ) {
    return this.decisions.reorderFactors(a.userId, id, b.ids);
  }

  @Patch(':id/factors/:factorId')
  updateFactor(
    @Auth() a: AuthContext,
    @Param('id', uuid()) id: string,
    @Param('factorId', uuid()) factorId: string,
    @Body(new ZodValidationPipe(updateFactorSchema)) b: UpdateFactorInput,
  ) {
    return this.decisions.updateFactor(a.userId, id, factorId, b);
  }

  @Delete(':id/factors/:factorId')
  removeFactor(
    @Auth() a: AuthContext,
    @Param('id', uuid()) id: string,
    @Param('factorId', uuid()) factorId: string,
  ) {
    return this.decisions.removeFactor(a.userId, id, factorId);
  }
}
