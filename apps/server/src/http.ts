// Error bodies follow ErrorResponse from packages/shared.
import type { FastifyError, FastifyInstance } from 'fastify';
import type { z } from 'zod';
import type { ApiErrorCode, ErrorResponse } from '@one-job/shared';

export class HttpError extends Error {
  readonly status: number;
  readonly code: ApiErrorCode;

  constructor(status: number, code: ApiErrorCode, message?: string) {
    super(message ?? code);
    this.status = status;
    this.code = code;
  }
}

/** Parses a request body with a shared schema, or throws a 400. */
export function parseBody<S extends z.ZodType>(schema: S, body: unknown): z.infer<S> {
  const result = schema.safeParse(body ?? {});
  if (!result.success) {
    const first = result.error.issues[0];
    throw new HttpError(
      400,
      'bad_request',
      first ? `${first.path.join('.')}: ${first.message}` : undefined,
    );
  }
  return result.data;
}

function isFastifyError(err: unknown): err is FastifyError {
  return err instanceof Error && typeof (err as FastifyError).statusCode === 'number';
}

export function installErrorHandler(
  app: FastifyInstance,
  onServerError?: (err: unknown, url: string) => void,
): void {
  app.setErrorHandler((err, req, reply) => {
    let status = 500;
    let body: ErrorResponse = { error: 'internal' };
    if (err instanceof HttpError) {
      status = err.status;
      body = { error: err.code, message: err.message };
    } else if (isFastifyError(err) && err.statusCode === 429) {
      status = 429;
      body = { error: 'rate_limited', message: err.message };
    } else if (isFastifyError(err) && err.statusCode !== undefined && err.statusCode < 500) {
      status = err.statusCode;
      body = { error: 'bad_request', message: err.message };
    }
    if (status >= 500) {
      req.log.error({ err }, 'request failed');
      onServerError?.(err, req.url);
    }
    return reply.status(status).send(body);
  });
  app.setNotFoundHandler((_req, reply) => {
    const body: ErrorResponse = { error: 'not_found' };
    return reply.status(404).send(body);
  });
}
