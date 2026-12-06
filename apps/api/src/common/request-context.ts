import { AsyncLocalStorage } from 'node:async_hooks';
import { Injectable, type NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import type { Conference, ConferenceRecord } from '@openconferences/db';

/** The conference as the guard reads it and services use it: the row with its phases. */
type RememberedConference = Conference & Pick<ConferenceRecord, 'phases'>;

/** What one request has already read and may reuse, so it is not read twice. */
interface RequestContext {
  method: string;
  /** Conference rows the permission guard read, keyed by who read them and which one. */
  conferences: Map<string, RememberedConference>;
}

const storage = new AsyncLocalStorage<RequestContext>();

@Injectable()
export class RequestContextMiddleware implements NestMiddleware {
  use(request: Request, _response: Response, next: NextFunction): void {
    storage.run({ method: request.method, conferences: new Map() }, next);
  }
}

const key = (userId: string, conferenceId: string) => `${userId}:${conferenceId}`;

/**
 * Keeps the conference row the guard read for the rest of this request. Only
 * for requests that read: one that changes the conference must see its new row.
 */
export function rememberConference(userId: string, conference: RememberedConference): void {
  const context = storage.getStore();
  if (context?.method === 'GET') context.conferences.set(key(userId, conference.id), conference);
}

/** The conference row already read in this request for this person, if any. A copy, so callers cannot alter it. */
export function rememberedConference(
  userId: string,
  conferenceId: string,
): RememberedConference | undefined {
  const conference = storage.getStore()?.conferences.get(key(userId, conferenceId));
  return conference
    ? { ...conference, phases: conference.phases.map((phase) => ({ ...phase })) }
    : undefined;
}
