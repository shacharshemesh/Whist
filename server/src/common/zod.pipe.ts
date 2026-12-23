import type { PipeTransform } from '@nestjs/common';
import type { z } from 'zod';
import { ClientError } from './client-error';

/** Payloads come from outside, so nothing is trusted before this. */
export class ZodPipe<S extends z.ZodType> implements PipeTransform<unknown, z.output<S>> {
  constructor(private schema: S) {}

  transform(payload: unknown): z.output<S> {
    const result = this.schema.safeParse(payload);
    if (!result.success) throw new ClientError('invalid');
    return result.data;
  }
}
