import { redactSecrets } from './sanitize.js';

export type GitHubApiErrorCode =
  | 'USER_NOT_FOUND'
  | 'RATE_LIMITED'
  | 'UNAUTHORIZED'
  | 'BAD_RESPONSE'
  | 'NETWORK'
  | 'INVALID_INPUT';

export class GitHubApiError extends Error {
  readonly code: GitHubApiErrorCode;
  readonly status?: number;
  readonly documentationUrl?: string;

  constructor(
    code: GitHubApiErrorCode,
    message: string,
    options?: { status?: number; documentationUrl?: string; cause?: unknown },
  ) {
    super(
      redactSecrets(message),
      options?.cause !== undefined ? { cause: options.cause } : undefined,
    );
    this.name = 'GitHubApiError';
    this.code = code;
    this.status = options?.status;
    this.documentationUrl = options?.documentationUrl
      ? redactSecrets(options.documentationUrl)
      : undefined;
  }
}
