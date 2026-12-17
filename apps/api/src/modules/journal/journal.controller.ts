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
  ActionDto,
  ActionsResponse,
  OutcomeResponse,
  ReviewDto,
  ReviewsResponse,
} from '@whatif/contracts';
import {
  createActionSchema,
  createReviewSchema,
  putOutcomeSchema,
  updateActionSchema,
  type CreateActionInput,
  type CreateReviewInput,
  type PutOutcomeInput,
  type UpdateActionInput,
} from '@whatif/validation';
import { Auth, type AuthContext } from '../../common/auth.decorators';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { JournalService } from './journal.service';

const uuid = () => new ParseUUIDPipe({ version: '4' });

@Controller('decisions/:id')
export class JournalController {
  constructor(private readonly journal: JournalService) {}

  @Get('outcome')
  outcome(@Auth() a: AuthContext, @Param('id', uuid()) id: string): Promise<OutcomeResponse> {
    return this.journal.getOutcome(a.userId, id);
  }

  @Put('outcome')
  putOutcome(
    @Auth() a: AuthContext,
    @Param('id', uuid()) id: string,
    @Body(new ZodValidationPipe(putOutcomeSchema)) b: PutOutcomeInput,
  ): Promise<OutcomeResponse> {
    return this.journal.putOutcome(a.userId, id, b);
  }

  @HttpCode(200)
  @Post('reopen')
  reopen(@Auth() a: AuthContext, @Param('id', uuid()) id: string): Promise<OutcomeResponse> {
    return this.journal.reopen(a.userId, id);
  }

  @Get('actions')
  actions(@Auth() a: AuthContext, @Param('id', uuid()) id: string): Promise<ActionsResponse> {
    return this.journal.listActions(a.userId, id);
  }

  @HttpCode(201)
  @Post('actions')
  createAction(
    @Auth() a: AuthContext,
    @Param('id', uuid()) id: string,
    @Body(new ZodValidationPipe(createActionSchema)) b: CreateActionInput,
  ): Promise<ActionDto> {
    return this.journal.createAction(a.userId, id, b);
  }

  @Patch('actions/:actionId')
  updateAction(
    @Auth() a: AuthContext,
    @Param('id', uuid()) id: string,
    @Param('actionId', uuid()) actionId: string,
    @Body(new ZodValidationPipe(updateActionSchema)) b: UpdateActionInput,
  ): Promise<ActionDto> {
    return this.journal.updateAction(a.userId, id, actionId, b);
  }

  @HttpCode(204)
  @Delete('actions/:actionId')
  deleteAction(
    @Auth() a: AuthContext,
    @Param('id', uuid()) id: string,
    @Param('actionId', uuid()) actionId: string,
    @Query('version', ParseIntPipe) version: number,
  ): Promise<void> {
    return this.journal.deleteAction(a.userId, id, actionId, version);
  }

  @Get('reviews')
  reviews(@Auth() a: AuthContext, @Param('id', uuid()) id: string): Promise<ReviewsResponse> {
    return this.journal.listReviews(a.userId, id);
  }

  @HttpCode(201)
  @Post('reviews')
  createReview(
    @Auth() a: AuthContext,
    @Param('id', uuid()) id: string,
    @Body(new ZodValidationPipe(createReviewSchema)) b: CreateReviewInput,
  ): Promise<ReviewDto> {
    return this.journal.createReview(a.userId, id, b);
  }
}
