import { createApiClient } from './api';

/** The API client used from the browser. Uploads can be slow, so they go around its timeout. */
export const api = createApiClient();

/**
 * How many rows a list asks for at once. The API gives up to 500 for most
 * lists (MAX_PAGE_LIMIT in the schemas package), so nearly every list arrives
 * in one request; a longer one still follows the cursor. Email logs keep
 * their own, smaller limit.
 */
export const PAGE_SIZE = 500;

/** A failed request, with the sentence the API gave for it. */
export class ApiProblem extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code?: string,
  ) {
    super(message);
    this.name = 'ApiProblem';
  }
}

interface Result {
  status: number;
  body: unknown;
}

/**
 * Returns the body of a response whose status is the expected one, and
 * throws an ApiProblem carrying the API's own explanation otherwise.
 */
export function expectStatus<R extends Result, S extends R['status']>(
  result: R,
  status: S,
  fallback: string,
): Extract<R, { status: S }>['body'] {
  if (result.status === status) return result.body as Extract<R, { status: S }>['body'];
  const problem = (result.body ?? {}) as { detail?: unknown; code?: unknown };
  throw new ApiProblem(
    typeof problem.detail === 'string' ? problem.detail : fallback,
    result.status,
    typeof problem.code === 'string' ? problem.code : undefined,
  );
}

export function problemText(error: unknown, fallback: string): string {
  if (error instanceof ApiProblem) return error.message;
  if (error instanceof DOMException && error.name === 'TimeoutError')
    return 'That took too long. Check your connection and try again.';
  return fallback;
}
