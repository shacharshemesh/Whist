import type { ErrorCode } from '@whist/shared/protocol';

/** A refusal the client is told about, as an error code in its acknowledgement. */
export class ClientError extends Error {
  constructor(readonly code: ErrorCode) {
    super(code);
  }
}
