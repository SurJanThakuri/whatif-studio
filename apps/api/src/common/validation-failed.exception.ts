import { HttpException, HttpStatus } from '@nestjs/common';
import type { ApiFieldError } from '@whatif/contracts';

export class ValidationFailedException extends HttpException {
  constructor(readonly fields: ApiFieldError[]) {
    super('Some fields need attention.', HttpStatus.UNPROCESSABLE_ENTITY);
  }
}
