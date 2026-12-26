import { describe, expect, it } from 'vitest';
import { apiContract } from '@openconferences/contracts';
import { MAX_PAGE_LIMIT } from '@openconferences/schemas';
import { PAGE_SIZE } from './browser-api';

describe('page size', () => {
  // Each of these is asked for PAGE_SIZE rows at a time somewhere in the app.
  // If one stopped accepting a full page, its screen would fail to load.
  const lists = [
    ['billing', 'listStudentVerifications'],
    ['conferences', 'listMembers'],
    ['conferences', 'listTracks'],
    ['messaging', 'listNotificationTemplates'],
    ['organizations', 'list'],
    ['outreach', 'listRecipients'],
    ['review', 'listDecisions'],
    ['review', 'listInvitations'],
    ['review', 'listMyAssignments'],
    ['review', 'listPaperReviews'],
    ['submission', 'listPapers'],
  ] as const;

  it('is no larger than the API allows', () => {
    expect(PAGE_SIZE).toBeLessThanOrEqual(MAX_PAGE_LIMIT);
  });

  it.each(lists)('%s.%s accepts a full page', (group, name) => {
    const routes = apiContract[group] as unknown as Record<
      string,
      { query?: { safeParse: (value: unknown) => { success: boolean } } }
    >;
    expect(routes[name]?.query?.safeParse({ limit: PAGE_SIZE }).success).toBe(true);
  });
});
