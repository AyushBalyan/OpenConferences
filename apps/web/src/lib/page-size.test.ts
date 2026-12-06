import { describe, expect, it } from 'vitest';
import { apiContract } from '@openconferences/contracts';
import { MAX_PAGE_LIMIT } from '@openconferences/schemas';
import { PAGE_SIZE } from './api-client';

describe('page size', () => {
  // Each of these is fetched whole by fetchAllPages. If one stops accepting a full page,
  // its screen would fail with a validation error in production.
  const wholeLists = [
    ['organizations', 'list'],
    ['conferences', 'list'],
    ['conferences', 'listTracks'],
    ['conferences', 'listMembers'],
    ['submission', 'listPapers'],
    ['submission', 'listPaperSummaries'],
    ['messaging', 'listNotificationTemplates'],
    ['review', 'listRounds'],
    ['review', 'listInvitations'],
    ['review', 'getPaperPool'],
    ['review', 'listCoi'],
    ['review', 'listBids'],
    ['review', 'listAssignments'],
    ['review', 'listMyAssignments'],
    ['review', 'listPaperReviews'],
    ['review', 'listDecisions'],
    ['billing', 'listStudentVerifications'],
    ['billing', 'listRegistrations'],
    ['outreach', 'listRecipients'],
  ] as const;

  it('is no larger than the API allows', () => {
    expect(PAGE_SIZE).toBeLessThanOrEqual(MAX_PAGE_LIMIT);
  });

  it.each(wholeLists)('%s.%s accepts a full page', (group, name) => {
    const routes = apiContract[group] as Record<string, { query?: unknown }>;
    const query = routes[name]?.query as
      { safeParse: (value: unknown) => { success: boolean } } | undefined;
    expect(query?.safeParse({ limit: PAGE_SIZE }).success).toBe(true);
  });
});
