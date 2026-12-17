import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus } from '@nestjs/common';
import type { Request, Response } from 'express';
import type { ApiErrorBody } from '@whatif/contracts';
import type { JsonLogger } from './logger';
import { ValidationFailedException } from './validation-failed.exception';

const CODE_BY_STATUS: Record<number, string> = {
  400: 'BAD_REQUEST',
  401: 'UNAUTHENTICATED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  409: 'CONFLICT',
  422: 'VALIDATION_FAILED',
  429: 'RATE_LIMITED',
};

/** Carries a stable machine-readable code for domain errors (e.g. INVALID_CREDENTIALS). */
export class DomainException extends HttpException {
  constructor(
    status: number,
    readonly code: string,
    message: string,
  ) {
    super(message, status);
  }
}

/** Single consistent error format; never leaks stack traces or internals. */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  constructor(private readonly logger: JsonLogger) {}

  catch(exception: unknown, host: ArgumentsHost) {
    const ctx = host.switchToHttp();
    const req = ctx.getRequest<Request>();
    const res = ctx.getResponse<Response>();
    const isHttp = exception instanceof HttpException;
    const status = isHttp ? exception.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR;
    const code =
      exception instanceof DomainException
        ? exception.code
        : (CODE_BY_STATUS[status] ?? (status >= 500 ? 'INTERNAL_ERROR' : 'REQUEST_FAILED'));
    // A DomainException's message is written for users, so it is safe to show even for 5xx
    // (e.g. an optional AI provider being unavailable). Anything else at 5xx stays generic.
    const domain = exception instanceof DomainException;
    const message =
      status >= 500 && !domain
        ? 'Something went wrong on our side.'
        : isHttp
          ? exception.message
          : 'Request failed.';

    if (status >= 500 && domain) {
      this.logger.warn(`${code} on ${req.method} ${req.path} [${req.requestId}]`);
    } else if (status >= 500) {
      const stack = exception instanceof Error ? exception.stack : undefined;
      this.logger.error(`Unhandled error on ${req.method} ${req.path} [${req.requestId}]`, stack);
    }

    const body: ApiErrorBody = { error: { code, message, requestId: req.requestId } };
    if (exception instanceof ValidationFailedException) body.error.fields = exception.fields;
    res.setHeader('Cache-Control', 'no-store');
    res.status(status).json(body);
  }
}
