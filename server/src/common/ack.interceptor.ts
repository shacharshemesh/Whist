import { Injectable, Logger, type CallHandler, type ExecutionContext, type NestInterceptor } from '@nestjs/common';
import type { Result } from '@whist/shared/protocol';
import { catchError, map, of, type Observable } from 'rxjs';
import { ClientError } from './client-error';

/** Turns what a handler returns or throws into the Result that the client's acknowledgement expects. */
@Injectable()
export class AckInterceptor implements NestInterceptor {
  private logger = new Logger(AckInterceptor.name);

  intercept(_context: ExecutionContext, next: CallHandler): Observable<Result<unknown>> {
    return next.handle().pipe(
      map((data): Result<unknown> => ({ ok: true, data: data ?? null })),
      catchError((error: unknown) => {
        if (error instanceof ClientError) return of<Result>({ ok: false, error: error.code });
        this.logger.error(error);
        return of<Result>({ ok: false, error: 'serverError' });
      }),
    );
  }
}
