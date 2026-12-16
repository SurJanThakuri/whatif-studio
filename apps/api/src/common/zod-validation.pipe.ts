import { type PipeTransform } from '@nestjs/common';
import type { ZodTypeAny, z } from 'zod';
import { ValidationFailedException } from './validation-failed.exception';

/** Server-side validation at the API boundary using the shared Zod schemas. */
export class ZodValidationPipe<S extends ZodTypeAny> implements PipeTransform<unknown, z.output<S>> {
  constructor(private readonly schema: S) {}

  transform(value: unknown): z.output<S> {
    const result = this.schema.safeParse(value ?? {});
    if (result.success) return result.data;
    throw new ValidationFailedException(
      result.error.issues.map((i) => ({
        path: i.path.join('.'),
        code: i.code.toUpperCase(),
        message: i.message,
      })),
    );
  }
}
