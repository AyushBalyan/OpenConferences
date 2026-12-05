import { describe, expect, it, vi } from 'vitest';
import { apiContract } from '@openconferences/contracts';
import type { ApiFetcher } from '@ts-rest/core';
import { MEMO_LIFETIME_MS, REMEMBERED_ROUTES, createApiMemo } from './api-memo';

type Args = Parameters<ApiFetcher>[0];
type Answer = Awaited<ReturnType<ApiFetcher>>;

const answer = (body: unknown, status = 200): Answer => ({ status, body, headers: new Headers() });

function request(template: string, path = template, method = 'GET'): Args {
  return {
    route: { method, path: template } as Args['route'],
    path: `https://api.test${path}`,
    method,
    headers: {},
    body: undefined,
    rawBody: undefined,
    rawQuery: undefined,
    contentType: undefined,
  } as Args;
}

function setup() {
  let time = 1_000;
  const fetcher = vi.fn<ApiFetcher>(async () => answer({ data: [{ id: 'a' }] }));
  const memo = createApiMemo({ fetcher, now: () => time });
  return { fetcher, memo, advance: (ms: number) => (time += ms) };
}

const PAPERS = '/conferences/:conferenceId/papers';
const PAPER = '/conferences/:conferenceId/papers/:paperId';

describe('api memo', () => {
  it('answers a repeated read from memory until the lifetime runs out', async () => {
    const { fetcher, memo, advance } = setup();
    await memo.api(request(PAPERS, '/conferences/c1/papers'));
    advance(MEMO_LIFETIME_MS - 1);
    await memo.api(request(PAPERS, '/conferences/c1/papers'));
    expect(fetcher).toHaveBeenCalledTimes(1);
    advance(1);
    await memo.api(request(PAPERS, '/conferences/c1/papers'));
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('keeps answers apart by their full address', async () => {
    const { fetcher, memo } = setup();
    await memo.api(request(PAPERS, '/conferences/c1/papers?mine=true'));
    await memo.api(request(PAPERS, '/conferences/c1/papers?mine=false'));
    await memo.api(request(PAPERS, '/conferences/c2/papers?mine=true'));
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it('gives each caller its own copy', async () => {
    const { memo } = setup();
    const first = await memo.api(request(PAPERS));
    (first.body as { data: unknown[] }).data.push('changed by a screen');
    const second = await memo.api(request(PAPERS));
    expect(second.body).toEqual({ data: [{ id: 'a' }] });
    expect(second.body).not.toBe(first.body);
  });

  it('shares one request between callers that ask at the same moment', async () => {
    const { fetcher, memo } = setup();
    const [one, two] = await Promise.all([memo.api(request(PAPERS)), memo.api(request(PAPERS))]);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(one.body).toEqual(two.body);
    expect(one.body).not.toBe(two.body);
  });

  it('always fetches a route that is not on the list', async () => {
    const { fetcher, memo } = setup();
    await memo.api(request(PAPER, '/conferences/c1/papers/p1'));
    await memo.api(request(PAPER, '/conferences/c1/papers/p1'));
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('forgets everything after a save', async () => {
    const { fetcher, memo } = setup();
    await memo.api(request(PAPERS));
    await memo.api(request(PAPER, '/conferences/c1/papers/p1', 'PATCH'));
    await memo.api(request(PAPERS));
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it('forgets everything even when the save fails', async () => {
    const { fetcher, memo } = setup();
    await memo.api(request(PAPERS));
    fetcher.mockRejectedValueOnce(new Error('network'));
    await expect(memo.api(request(PAPER, PAPER, 'DELETE'))).rejects.toThrow('network');
    await memo.api(request(PAPERS));
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it('does not keep a read that was already under way when a save was made', async () => {
    const { fetcher, memo } = setup();
    let finishRead: (value: Answer) => void = () => undefined;
    fetcher.mockImplementationOnce(() => new Promise<Answer>((resolve) => (finishRead = resolve)));
    const slowRead = memo.api(request(PAPERS));
    await memo.api(request(PAPER, PAPER, 'POST'));
    finishRead(answer({ data: ['read before the save'] }));
    await slowRead;
    const after = await memo.api(request(PAPERS));
    expect(after.body).toEqual({ data: [{ id: 'a' }] });
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it('does not join a read that began before a save', async () => {
    const { fetcher, memo } = setup();
    let finishRead: (value: Answer) => void = () => undefined;
    fetcher.mockImplementationOnce(() => new Promise<Answer>((resolve) => (finishRead = resolve)));
    const slowRead = memo.api(request(PAPERS));
    await memo.api(request(PAPER, PAPER, 'POST'));
    const fresh = await memo.api(request(PAPERS));
    finishRead(answer({ data: ['read before the save'] }));
    await slowRead;
    expect(fresh.body).toEqual({ data: [{ id: 'a' }] });
  });

  it('keeps only successful answers', async () => {
    const { fetcher, memo } = setup();
    fetcher.mockResolvedValueOnce(answer({ detail: 'Forbidden' }, 403));
    await memo.api(request(PAPERS));
    await memo.api(request(PAPERS));
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('keeps nothing from a request that failed', async () => {
    const { fetcher, memo } = setup();
    fetcher.mockRejectedValueOnce(new Error('offline'));
    await expect(memo.api(request(PAPERS))).rejects.toThrow('offline');
    await memo.api(request(PAPERS));
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('forgets everything when any answer says the person is not signed in', async () => {
    const { fetcher, memo } = setup();
    await memo.api(request(PAPERS));
    fetcher.mockResolvedValueOnce(answer({ detail: 'Unauthorized' }, 401));
    await memo.api(request('/auth/me'));
    await memo.api(request(PAPERS));
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it('forgets everything on request', async () => {
    const { fetcher, memo } = setup();
    await memo.api(request(PAPERS));
    memo.clear();
    await memo.api(request(PAPERS));
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it('does not pass one caller’s abort signal to the shared request', async () => {
    const { fetcher, memo } = setup();
    const controller = new AbortController();
    await memo.api({ ...request(PAPERS), fetchOptions: { signal: controller.signal } });
    expect(fetcher.mock.calls[0]![0].fetchOptions).toEqual({});
  });
});

describe('remembered routes', () => {
  const gets = Object.entries(
    apiContract as unknown as Record<string, Record<string, { method: string; path: string }>>,
  ).flatMap(([group, routes]) =>
    Object.entries(routes)
      .filter(([, route]) => route?.method === 'GET')
      .map(([name, route]) => ({ name: `${group}.${name}`, path: route.path })),
  );

  it.each([...REMEMBERED_ROUTES])('%s is a read route in the API contract', (path) => {
    expect(gets.filter((route) => route.path === path)).toHaveLength(1);
  });

  it('is exactly the agreed list', () => {
    const names = gets
      .filter((route) => REMEMBERED_ROUTES.has(route.path))
      .map((route) => route.name)
      .sort();
    expect(names).toEqual([
      'analytics.getOverview',
      'conferences.get',
      'conferences.list',
      'conferences.listMembers',
      'conferences.listTracks',
      'messaging.listNotificationTemplates',
      'review.getCoordination',
      'review.getCoordinationSummary',
      'review.listBids',
      'review.listDecisions',
      'review.listReviewProgress',
      'review.listRounds',
      'submission.listPaperSummaries',
      'submission.listPapers',
    ]);
  });

  it.each([
    'auth.me',
    'auth.dashboard',
    'submission.getPaper',
    'submission.downloadVersion',
    'billing.getRegistration',
    'billing.listRegistrations',
    'billing.listStudentVerifications',
    'billing.downloadStudentVerification',
    'messaging.listInbox',
    'messaging.countConferenceUpdates',
    'messaging.listNotificationLogs',
    'review.getAssignmentReview',
    'review.listPaperReviews',
    'review.getRebuttal',
    'review.getPaperDecision',
  ])('%s is never remembered', (name) => {
    const route = gets.find((item) => item.name === name);
    expect(route, 'the route exists').toBeTruthy();
    expect(REMEMBERED_ROUTES.has(route!.path)).toBe(false);
  });
});
