import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import type {
  AiStatusDto,
  ExplanationDraft,
  ReviewQuestionsDraft,
  StructuredDecisionDraft,
  VariableSuggestionsDraft,
} from '@whatif/contracts';
import {
  decisionAiRequestSchema,
  explainSnapshotRequestSchema,
  structureDecisionRequestSchema,
  type DecisionAiRequest,
  type ExplainSnapshotRequest,
  type StructureDecisionRequest,
} from '@whatif/validation';
import { Auth, type AuthContext } from '../../common/auth.decorators';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { AiService } from './ai.service';

@Controller('ai')
export class AiController {
  constructor(private readonly ai: AiService) {}

  @Get('status')
  status(@Auth() a: AuthContext): Promise<AiStatusDto> {
    return this.ai.status(a.userId);
  }

  @HttpCode(200)
  @Post('structure-decision')
  structure(
    @Auth() a: AuthContext,
    @Body(new ZodValidationPipe(structureDecisionRequestSchema)) b: StructureDecisionRequest,
  ): Promise<StructuredDecisionDraft> {
    return this.ai.structureDecision(a.userId, b);
  }

  @HttpCode(200)
  @Post('suggest-variables')
  variables(
    @Auth() a: AuthContext,
    @Body(new ZodValidationPipe(decisionAiRequestSchema)) b: DecisionAiRequest,
  ): Promise<VariableSuggestionsDraft> {
    return this.ai.suggestVariables(a.userId, b.decisionId);
  }

  @HttpCode(200)
  @Post('suggest-review-questions')
  review(
    @Auth() a: AuthContext,
    @Body(new ZodValidationPipe(decisionAiRequestSchema)) b: DecisionAiRequest,
  ): Promise<ReviewQuestionsDraft> {
    return this.ai.suggestReviewQuestions(a.userId, b.decisionId);
  }

  @HttpCode(200)
  @Post('explain-snapshot')
  explain(
    @Auth() a: AuthContext,
    @Body(new ZodValidationPipe(explainSnapshotRequestSchema)) b: ExplainSnapshotRequest,
  ): Promise<ExplanationDraft> {
    return this.ai.explainSnapshot(a.userId, b.decisionId, b.snapshotId);
  }
}
