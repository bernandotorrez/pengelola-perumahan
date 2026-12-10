export class AppError extends Error {
  readonly code: string;
  readonly messageKey: string;
  override readonly cause?: unknown;

  constructor(code: string, messageKey: string, cause?: unknown) {
    super(messageKey);
    this.name = 'AppError';
    this.code = code;
    this.messageKey = messageKey;
    this.cause = cause;
  }
}

interface PgErrorLike {
  code?: unknown;
  message?: unknown;
  status?: unknown;
}

function isPgErrorLike(err: unknown): err is PgErrorLike {
  return typeof err === 'object' && err !== null;
}

export function toAppError(err: unknown): AppError {
  if (err instanceof AppError) {
    return err;
  }

  if (err instanceof TypeError && /fetch|network/i.test(err.message)) {
    return new AppError('NETWORK_ERROR', 'errors.network', err);
  }

  if (isPgErrorLike(err)) {
    const code = typeof err.code === 'string' ? err.code : '';
    const message = typeof err.message === 'string' ? err.message : '';

    if (code === '42501') {
      return new AppError('42501', 'errors.forbidden', err);
    }
    if (code === '23505') {
      return new AppError('23505', 'errors.duplicate', err);
    }
    if (code === 'P0001' && message.trim().length > 0) {
      return new AppError('P0001', message.trim(), err);
    }
    if (code === 'PGRST116') {
      return new AppError('PGRST116', 'errors.not_found', err);
    }
    if (typeof err.status === 'number' && err.status === 403) {
      return new AppError('403', 'errors.forbidden', err);
    }
    if (typeof err.status === 'number' && err.status === 404) {
      return new AppError('404', 'errors.not_found', err);
    }
    if (message.includes('Failed to fetch')) {
      return new AppError('NETWORK_ERROR', 'errors.network', err);
    }
  }

  return new AppError('UNKNOWN', 'errors.unknown', err);
}
