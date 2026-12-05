import { test, expect, type Page } from '@playwright/test';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const conferenceId = id(1),
  userId = id(2);
const path = `/dashboard/conferences/${conferenceId}/reviews/decisions`;

async function mockApi(
  page: Page,
  options: {
    role?: string;
    withoutCycles?: boolean;
    many?: boolean;
    failDecision?: boolean;
    failLogs?: boolean;
    partialBulk?: boolean;
    reviewsReleased?: boolean;
    additionalHidden?: boolean;
    failRelease?: boolean;
    failReleaseStatus?: boolean;
  } = {},
) {
  const requests: Array<{ endpoint: string; body: Record<string, unknown> }> = [];
  const logs: Array<Record<string, unknown>> = [];
  const releasedCycles = new Set<string>();
  const conference = {
    id: conferenceId,
    organizationId: conferenceId,
    name: 'Decision test conference',
    slug: 'decision-test',
    status: 'REVIEWING',
    blindingMode: 'DOUBLE',
    version: 1,
    myRoles: [options.role ?? 'ORGANIZER'],
  };
  const papers = [
    {
      id: id(10),
      title: 'Reliable review systems',
      submissionNumber: 'SYS-A1',
      status: 'UNDER_REVIEW',
    },
    {
      id: id(11),
      title: 'Privacy in conference workflows',
      submissionNumber: 'SYS-B2',
      status: 'UNDER_REVIEW',
    },
    {
      id: id(12),
      title: 'Recorded reliable systems',
      submissionNumber: 'REC-C3',
      status: 'DECISION_MADE',
    },
    {
      id: id(13),
      title: 'Recorded privacy workflows',
      submissionNumber: 'REC-D4',
      status: 'DECISION_MADE',
    },
    ...(options.many
      ? Array.from({ length: 100 }, (_, i) => ({
          id: id(1000 + i),
          title: `Additional paper ${i}`,
          submissionNumber: `EXTRA-${i}`,
          status: 'UNDER_REVIEW',
        }))
      : []),
  ].map((p) => ({
    ...p,
    version: 1,
    conferenceId,
    organizationId: conferenceId,
    currentVersionId: null,
    authorships: [{ fullName: 'Mira Author', email: 'mira@example.test', isCorresponding: true }],
  }));
  const rounds = papers.map((p, i) => ({
    id: id(2000 + i),
    paperId: p.id,
    conferenceId,
    organizationId: conferenceId,
    roundNumber: 1,
    reviewStage: 'IN_REVIEW',
    version: 1,
    submissionNumber: p.submissionNumber,
  }));
  if (options.withoutCycles) rounds.splice(0, 2);
  const decisions = papers
    .filter((p) => p.status === 'DECISION_MADE')
    .map((p, i) => ({
      id: id(3000 + i),
      paperId: p.id,
      roundId: rounds.find((r) => r.paperId === p.id)!.id,
      paperTitle: p.title,
      submissionNumber: p.submissionNumber,
      roundNumber: 1,
      outcome: 'ACCEPT',
      rationale: 'Ready for publication',
      notifiedAt: null,
      decidedById: userId,
      createdAt: '2026-10-20T10:00:00Z',
      version: 1,
    }));
  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url());
    const endpoint = url.pathname.replace('/api/v1', '');
    let body: unknown = { data: [], nextCursor: null };
    let status = 200;
    if (route.request().method() === 'PATCH' && /\/decisions\/[^/]+$/.test(endpoint)) {
      const input = route.request().postDataJSON() ?? {};
      requests.push({ endpoint, body: input });
      const decision = decisions.find((row) => endpoint.endsWith(row.id))!;
      decision.rationale = input.rationale;
      decision.version += 1;
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(decision),
      });
      return;
    }
    if (route.request().method() === 'POST') {
      const input = route.request().postDataJSON() ?? {};
      requests.push({ endpoint, body: input });
      if (endpoint.endsWith('/reviews/release')) {
        if (options.failRelease) {
          await route.fulfill({
            status: 409,
            contentType: 'application/json',
            body: JSON.stringify({ detail: 'Review round was modified by another request' }),
          });
          return;
        }
        const round = rounds.find((r) => endpoint.includes(r.id))!;
        releasedCycles.add(round.id);
        round.version += 1;
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ releasedCount: 2, round, message: 'Reviews released to authors' }),
        });
        return;
      }
      if (endpoint.endsWith('/decision')) {
        if (options.failDecision) {
          await route.fulfill({ status: 500, contentType: 'application/json', body: '{}' });
          return;
        }
        const paper = papers.find((row) => endpoint.includes(row.id))!;
        const decision = {
          ...decisions[0]!,
          id: id(3500),
          paperId: paper.id,
          paperTitle: paper.title,
          submissionNumber: paper.submissionNumber,
          roundId: input.roundId ?? id(2900),
          outcome: input.outcome,
          rationale: input.rationale,
          notifiedAt: null,
        };
        decisions.push(decision);
        paper.status = 'DECISION_MADE';
        await route.fulfill({
          status: 201,
          contentType: 'application/json',
          body: JSON.stringify({ decision, message: 'Recorded', warnings: [] }),
        });
        return;
      }
      if (endpoint.endsWith('/decisions/bulk')) {
        const items = input.items as Array<{ paperId: string; outcome: string; rationale: string }>;
        const successful = items
          .filter((_, index) => !options.partialBulk || index === 0)
          .map((item, index) => {
            const paper = papers.find((row) => row.id === item.paperId)!;
            const decision = {
              ...decisions[0]!,
              ...item,
              id: id(3600 + index),
              paperTitle: paper.title,
              submissionNumber: paper.submissionNumber,
              roundId: rounds.find((round) => round.paperId === paper.id)?.id ?? id(2900 + index),
              notifiedAt: null,
            };
            decisions.push(decision);
            paper.status = 'DECISION_MADE';
            return decision;
          });
        await route.fulfill({
          status: 201,
          contentType: 'application/json',
          body: JSON.stringify({
            data: successful,
            failures: options.partialBulk
              ? [{ paperId: items[1]!.paperId, reason: 'Paper changed. Try again.' }]
              : [],
            message: 'Recorded',
          }),
        });
        return;
      }
      if (endpoint.endsWith('/decisions/notify')) {
        const decision = decisions.find((row) =>
          (input.paperIds as string[]).includes(row.paperId),
        )!;
        logs.push({
          id: id(5000),
          relatedEntity: 'Decision',
          relatedEntityId: decision.id,
          templateKey: decision.outcome === 'ACCEPT' ? 'decision.accepted' : 'decision.notified',
          toEmail: 'mira@example.test',
          status: 'QUEUED',
          queuedAt: new Date().toISOString(),
          sentAt: null,
        });
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ notifiedCount: 1, message: 'Queued' }),
        });
        return;
      }
      if (endpoint.endsWith('/resend')) {
        const original = logs.find((log) => endpoint.includes(String(log.id)))!;
        logs.push({
          ...original,
          id: id(5999),
          status: 'QUEUED',
          queuedAt: new Date().toISOString(),
          sentAt: null,
        });
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ logId: id(5999), message: 'Queued' }),
        });
        return;
      }
    }
    if (endpoint.endsWith('/get-session'))
      body = {
        session: {
          id: 'session',
          userId,
          token: 'test',
          expiresAt: new Date(Date.now() + 86400000).toISOString(),
        },
        user: {
          id: userId,
          name: 'Test Chair',
          email: 'chair@example.test',
          emailVerified: true,
          twoFactorEnabled: true,
        },
      };
    else if (endpoint === '/auth/me')
      body = {
        id: userId,
        name: 'Test Chair',
        email: 'chair@example.test',
        twoFactorEnabled: true,
      };
    else if (endpoint === '/conferences') body = { data: [conference], nextCursor: null };
    else if (endpoint === `/conferences/${conferenceId}`) body = conference;
    else if (/\/review-coordination(\/summary)?$/.test(endpoint)) {
      if (options.failReleaseStatus) status = 500;
      body = {
        data: rounds.map((round, index) => ({
          paperId: round.paperId,
          paperTitle: papers[index]!.title,
          submissionNumber: papers[index]!.submissionNumber,
          cycleId: round.id,
          cycleVersion: round.version,
          submittedReviewCount: index === 1 ? 0 : 2,
          reviewsReleasedAt:
            options.reviewsReleased || releasedCycles.has(round.id) ? '2026-10-21T10:00:00Z' : null,
          canReleaseReviews:
            index !== 1 &&
            (!options.reviewsReleased || options.additionalHidden) &&
            !releasedCycles.has(round.id),
        })),
      };
    } else if (endpoint.endsWith('/review-progress'))
      body = {
        data: papers.map((p, index) => ({
          paperId: p.id,
          cycleId: rounds.find((r) => r.paperId === p.id)?.id ?? null,
          roundNumber: rounds.some((r) => r.paperId === p.id) ? 1 : null,
          submittedReviewCount: options.withoutCycles || index === 1 ? 0 : 2,
          warning:
            options.withoutCycles || index === 1 ? '0 of 2 required reviews submitted' : null,
        })),
        minimumReviews: 2,
      };
    else if (endpoint.endsWith('/rounds')) body = { data: rounds, nextCursor: null };
    else if (endpoint.endsWith('/decisions')) body = { data: decisions, nextCursor: null };
    else if (endpoint.endsWith('/members'))
      body = {
        data: [{ userId, name: 'Test Chair', email: 'chair@example.test', roles: ['CHAIR'] }],
        nextCursor: null,
      };
    else if (endpoint.endsWith('/notification-logs')) {
      const requested = url.searchParams.get('templateKey');
      body = {
        data: logs.filter((log) => (log.templateKey ?? 'decision.notified') === requested),
        nextCursor: null,
      };
      if (options.failLogs) status = 500;
    } else if (endpoint.endsWith('/papers') || endpoint.endsWith('/paper-summaries')) {
      const offset = Number(url.searchParams.get('cursor') ?? 0);
      const limit = Number(url.searchParams.get('limit') ?? 100);
      body = {
        data: papers.slice(offset, offset + limit),
        nextCursor: offset + limit < papers.length ? String(offset + limit) : null,
      };
    } else if (endpoint.endsWith('/reviews')) {
      const paper = papers.find((p) => endpoint.includes(p.id))!;
      const round = rounds.find((r) => r.paperId === paper.id)!;
      body = {
        data: [
          {
            id: id(4000),
            paperId: paper.id,
            roundId: round.id,
            reviewerName: 'Ada Reviewer',
            reviewerEmail: 'ada@example.test',
            scores: { originality: 4 },
            recommendation: 'ACCEPT',
            confidence: 4,
            commentsToAuthors: 'Clear and well supported.',
            commentsToChairs: null,
            visibility: 'HIDDEN',
            submittedAt: new Date().toISOString(),
          },
          {
            id: id(4001),
            paperId: paper.id,
            roundId: round.id,
            reviewerName: '   ',
            reviewerEmail: 'unnamed@example.test',
            scores: { originality: 3 },
            recommendation: 'WEAK_ACCEPT',
            confidence: 3,
            commentsToAuthors: 'Useful contribution.',
            commentsToChairs: null,
            visibility: 'HIDDEN',
            submittedAt: new Date().toISOString(),
          },
        ],
        nextCursor: null,
      };
    } else if (endpoint.endsWith('/rebuttal')) body = { body: 'We clarified the evidence.' };
    else if (/\/papers\/[^/]+$/.test(endpoint)) body = papers.find((p) => endpoint.endsWith(p.id));
    else if (endpoint.includes('inbox')) body = { data: [], nextCursor: null, unreadCount: 0 };
    await route.fulfill({
      status,
      contentType: 'application/json',
      body: JSON.stringify(body),
      headers: {
        'access-control-allow-origin': 'http://localhost:3000',
        'access-control-allow-credentials': 'true',
      },
    });
  });
  return { requests, logs, rounds, decisions };
}

test('queue filters show readiness, draft counts, and paper-specific cycles', async ({ page }) => {
  await mockApi(page);
  await page.goto(`${path}/pending`);
  await expect(page.getByLabel('Review cycle', { exact: true })).toHaveCount(0);
  await expect(page.getByText('Conference progress')).toBeVisible();
  const filters = page.getByRole('group', { name: 'Paper queue' });
  await filters.getByRole('button', { name: /^Ready/ }).click();
  await expect(page.getByRole('heading', { name: 'Reliable review systems' })).toBeVisible();
  const queue = page.getByRole('navigation', { name: 'Papers awaiting decision' });
  await expect(queue.getByRole('button')).toHaveCount(1);
  await page.getByRole('radio', { name: /^Accept/ }).click();
  await filters.getByRole('button', { name: /^Drafted/ }).click();
  await expect(queue.getByRole('button')).toHaveCount(1);
  await filters.getByRole('button', { name: /^Awaiting reviews/ }).click();
  await expect(queue.getByRole('button')).toHaveCount(1);
  await expect(
    page.getByRole('heading', { name: 'Privacy in conference workflows' }),
  ).toBeVisible();
  await expect(queue.getByText('0 of 2 required reviews submitted')).toBeVisible();
});

test('drafts survive paper switches and reload, and discarding requires confirmation', async ({
  page,
}) => {
  await mockApi(page);
  await page.goto(`${path}/pending`);
  await page.getByRole('radio', { name: /^Accept/ }).click();
  await page.getByLabel('Message to authors').fill('Please retain this committee note.');
  await expect(page.getByRole('status').filter({ hasText: 'Draft saved' })).toBeVisible();
  await page.getByRole('button', { name: 'Next paper', exact: true }).click();
  await page.getByRole('button', { name: 'Previous paper', exact: true }).click();
  await expect(page.getByLabel('Message to authors')).toHaveValue(
    'Please retain this committee note.',
  );
  await page.reload();
  await expect(page.getByLabel('Message to authors')).toHaveValue(
    'Please retain this committee note.',
  );
  await expect(page.getByRole('radio', { name: /^Accept/ })).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await page.getByRole('button', { name: 'Discard draft', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel', exact: true }).click();
  await expect(page.getByLabel('Message to authors')).toHaveValue(
    'Please retain this committee note.',
  );
  await page.getByRole('button', { name: 'Discard draft', exact: true }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Discard draft', exact: true })
    .click();
  await expect(page.getByLabel('Message to authors')).toHaveValue('');
  await page.reload();
  await expect(page.getByLabel('Message to authors')).toHaveValue('');
});

test('recording confirms scope, sends notify false, and respects next-paper preference', async ({
  page,
}) => {
  const fixture = await mockApi(page);
  await page.goto(`${path}/pending`);
  await page.getByRole('radio', { name: /^Accept/ }).click();
  await page.getByLabel('Next paper after recording').uncheck();
  await page.getByRole('button', { name: 'Record accept', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('Reliable review systems');
  await expect(page.getByRole('dialog')).toContainText('No decision email will be sent');
  expect(fixture.requests).toHaveLength(0);
  await page.getByRole('dialog').getByRole('button', { name: 'Confirm and record' }).click();
  await expect(page.getByRole('heading', { name: 'Decision recorded', exact: true })).toBeVisible();
  expect(fixture.requests).toHaveLength(1);
  expect(fixture.requests[0]!.body.notify).toBe(false);
  expect(fixture.requests[0]!.body.roundId).toBe(id(2000));
  await page.getByRole('button', { name: 'Continue reviewing' }).click();
  await expect(
    page.getByRole('heading', { name: 'Privacy in conference workflows' }),
  ).toBeVisible();
});

test('failed recording retains the draft for retry', async ({ page }) => {
  await mockApi(page, { failDecision: true });
  await page.goto(`${path}/pending`);
  await page.getByRole('radio', { name: /^Accept/ }).click();
  await page.getByLabel('Message to authors').fill('Keep this note after failure.');
  await page.getByRole('button', { name: 'Record accept', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Confirm and record' }).click();
  await expect(
    page.getByRole('alert').filter({ hasText: 'Failed to record decision' }),
  ).toBeVisible();
  await page.reload();
  await expect(page.getByLabel('Message to authors')).toHaveValue('Keep this note after failure.');
});

test('bulk partial success keeps failed papers selected and preserves their drafts', async ({
  page,
}) => {
  const fixture = await mockApi(page, { partialBulk: true });
  await page.goto(`${path}/pending`);
  await page.getByRole('radio', { name: /^Accept/ }).click();
  await page.getByRole('button', { name: 'Next paper', exact: true }).click();
  await page.getByRole('radio', { name: /^Reject/ }).click();
  await page.getByLabel('Message to authors').fill('Retain failed bulk note.');
  await page.getByRole('checkbox', { name: 'Select all visible pending papers' }).check();
  await page.getByRole('button', { name: 'Record 2', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('0 of 2 required reviews submitted');
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Record 2 decisions', exact: true })
    .click();
  await expect(
    page.getByRole('alert').filter({ hasText: 'Paper changed. Try again.' }),
  ).toBeVisible();
  await expect(page.getByText('1 selected', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Message to authors')).toHaveValue('Retain failed bulk note.');
  expect(fixture.requests[0]!.body.notify).toBe(false);
});

test('review summary is factual and detailed reviews are expandable', async ({ page }) => {
  await mockApi(page);
  await page.goto(`${path}/pending`);
  await expect(page.getByText('1 Accept · 1 Weak accept', { exact: true })).toBeVisible();
  await expect(page.getByText('Leans accept', { exact: true })).toHaveCount(0);
  await expect(page.getByText('Clear and well supported.', { exact: true })).not.toBeVisible();
  await page.getByText('Review details', { exact: true }).first().click();
  await expect(page.getByText('Clear and well supported.', { exact: true })).toBeVisible();
  await page.getByText('Criterion scores', { exact: true }).click();
  await expect(page.getByRole('cell', { name: 'originality', exact: true })).toBeVisible();
});

test('recorded decisions show truthful delivery state and require recipient confirmation', async ({
  page,
}) => {
  const fixture = await mockApi(page);
  await page.goto(`${path}/recorded`);
  await expect(page.getByRole('table').getByText('Not sent', { exact: true })).toHaveCount(2);
  await expect(page.getByText('By Test Chair')).toHaveCount(2);
  await page.getByRole('button', { name: 'Details for Recorded reliable systems' }).click();
  await expect(page.getByText('Ready for publication', { exact: true }).first()).toBeVisible();
  await page.getByRole('button', { name: 'Review and send' }).first().click();
  await expect(page.getByRole('dialog')).toContainText('mira@example.test');
  expect(fixture.requests).toHaveLength(0);
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.getByRole('button', { name: 'Review and send' }).first().click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Send decision email', exact: true })
    .click();
  await expect(page.getByRole('table').getByText('Queued', { exact: true })).toBeVisible();
  expect(fixture.requests[0]!.body.paperIds).toEqual([id(12)]);
  expect(fixture.requests[0]!.endpoint).toContain(id(2002));
});

test('delivery states derive from email logs, never from notified timestamps', async ({ page }) => {
  const fixture = await mockApi(page);
  fixture.logs.push(
    {
      id: id(5001),
      relatedEntity: 'Decision',
      relatedEntityId: id(3000),
      status: 'SENT',
      queuedAt: '2026-10-20T10:00:00Z',
      sentAt: '2026-10-20T10:01:00Z',
    },
    {
      id: id(5002),
      relatedEntity: 'Decision',
      relatedEntityId: id(3001),
      status: 'FAILED',
      toEmail: 'mira@example.test',
      queuedAt: '2026-10-20T10:00:00Z',
      sentAt: null,
    },
  );
  await page.goto(`${path}/recorded`);
  await expect(page.getByRole('table').getByText('Sent', { exact: true })).toBeVisible();
  await expect(page.getByRole('table').getByText('Failed', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Review and retry' })).toBeVisible();
  await page.getByLabel('Filter decision email').selectOption('Failed');
  await expect(page.getByRole('row')).toHaveCount(2);
  await expect(
    page.getByRole('link', { name: 'Recorded privacy workflows', exact: true }),
  ).toBeVisible();
});

test('email log failures do not enable unsafe duplicate sending', async ({ page }) => {
  await mockApi(page, { failLogs: true });
  await page.goto(`${path}/recorded`);
  await expect(
    page.getByRole('table').getByText('Status unavailable', { exact: true }),
  ).toHaveCount(2);
  await expect(page.getByRole('button', { name: 'Review and send' })).toHaveCount(0);
  await expect(page.getByRole('table').getByText('Not sent', { exact: true })).toHaveCount(0);
});

test('chairs can send unsent decisions without access to the full email log', async ({ page }) => {
  const fixture = await mockApi(page, { role: 'CHAIR' });
  await page.goto(`${path}/recorded`);
  await page.getByRole('button', { name: 'Review and send' }).first().click();
  await expect(page.getByRole('dialog')).toContainText('mira@example.test');
  expect(fixture.requests).toHaveLength(0);
});

test('failed decision emails use the retry endpoint after recipient confirmation', async ({
  page,
}) => {
  const fixture = await mockApi(page);
  fixture.logs.push({
    id: id(5002),
    relatedEntity: 'Decision',
    relatedEntityId: id(3001),
    status: 'FAILED',
    toEmail: 'mira@example.test',
    queuedAt: '2026-10-20T10:00:00Z',
    sentAt: null,
  });
  await page.goto(`${path}/recorded`);
  await page.getByRole('button', { name: 'Review and retry' }).click();
  await expect(page.getByRole('dialog')).toContainText('mira@example.test');
  await page.getByRole('dialog').getByRole('button', { name: 'Retry email', exact: true }).click();
  await expect(page.getByRole('table').getByText('Queued', { exact: true })).toBeVisible();
  expect(fixture.requests[0]!.endpoint).toContain(`/notification-logs/${id(5002)}/resend`);
});

test('a new review cycle does not inherit an old decision draft', async ({ page }) => {
  const fixture = await mockApi(page);
  await page.goto(`${path}/pending`);
  await page.getByRole('radio', { name: /^Accept/ }).click();
  await page.getByLabel('Message to authors').fill('Old cycle note.');
  await expect(page.getByRole('status').filter({ hasText: 'Draft saved' })).toBeVisible();
  fixture.rounds[0]!.id = id(8888);
  fixture.rounds[0]!.roundNumber = 2;
  await page.reload();
  await expect(page.getByLabel('Message to authors')).toHaveValue('');
  await expect(page.getByRole('radio', { name: /^Accept/ })).toHaveAttribute(
    'aria-checked',
    'false',
  );
  await expect(page.getByText(/Review cycle 2/)).toBeVisible();
});

test('storage failures warn before leaving with an unprotected draft', async ({ page }) => {
  await page.addInitScript(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key.startsWith('decision-drafts:')) throw new Error('Storage unavailable');
      original.call(this, key, value);
    };
  });
  await mockApi(page);
  await page.goto(`${path}/pending`);
  await page.getByLabel('Message to authors').fill('Unsaved committee note.');
  await expect(page.getByRole('status').filter({ hasText: 'Draft not saved' })).toBeVisible();
  page.once('dialog', (dialog) => void dialog.dismiss());
  await page.getByRole('link', { name: 'All submissions', exact: true }).click();
  await expect(page).toHaveURL(`${path}/pending`);
  await expect(page.getByLabel('Message to authors')).toHaveValue('Unsaved committee note.');
});

test('pending decisions search matches title and code, with a recoverable empty state', async ({
  page,
}) => {
  await mockApi(page);
  await page.goto(`${path}/pending`);
  const queue = page.getByRole('navigation', { name: 'Papers awaiting decision' });
  const search = page.getByRole('searchbox', { name: 'Find a paper' });
  await expect(queue.getByRole('button')).toHaveCount(2);
  await search.fill('  PRIVACY  ');
  await expect(queue.getByRole('button')).toHaveCount(1);
  await expect(
    page.getByRole('heading', { name: 'Privacy in conference workflows' }),
  ).toBeVisible();
  await search.fill('sys-a1');
  await expect(page.getByRole('heading', { name: 'Reliable review systems' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Next paper' })).toBeDisabled();
  await search.fill('no matching paper');
  await expect(queue.getByRole('status')).toContainText('No pending papers match this search');
  await expect(page.getByRole('radiogroup', { name: 'Outcome' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Clear search' }).click();
  await expect(queue.getByRole('button')).toHaveCount(2);
});

test('search covers papers on later API pages', async ({ page }) => {
  await mockApi(page, { many: true });
  await page.goto(`${path}/pending`);
  await page.getByRole('searchbox', { name: 'Find a paper' }).fill('extra-99');
  await expect(page.getByRole('heading', { name: 'Additional paper 99' })).toBeVisible();
});

test('search limits bulk selection and preserves decision drafts', async ({ page }) => {
  await mockApi(page);
  await page.goto(`${path}/pending`);
  await page
    .getByRole('radio', { name: /Accept/ })
    .first()
    .click();
  await page.getByRole('checkbox', { name: 'Select all visible pending papers' }).check();
  await expect(page.getByText('2 selected', { exact: true })).toBeVisible();
  await page.getByRole('searchbox', { name: 'Find a paper' }).fill('SYS-B2');
  await expect(page.getByText('2 selected', { exact: true })).toHaveCount(0);
  await page.getByRole('checkbox', { name: 'Select all visible pending papers' }).check();
  await expect(page.getByText('1 selected', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Clear search' }).click();
  await expect(page.getByRole('radio', { name: /Accept/ }).first()).toHaveAttribute(
    'aria-checked',
    'true',
  );
  await expect(page.getByText('1 selected', { exact: true })).toHaveCount(0);
});

test('recorded decisions support title and code search', async ({ page }) => {
  await mockApi(page);
  await page.goto(`${path}/recorded`);
  const search = page.getByRole('searchbox', { name: 'Find a paper' });
  await search.fill('RELIABLE');
  await expect(
    page.getByRole('link', { name: 'Recorded reliable systems', exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Recorded privacy workflows', exact: true }),
  ).toHaveCount(0);
  await search.fill('rec-d4');
  await expect(
    page.getByRole('link', { name: 'Recorded privacy workflows', exact: true }),
  ).toBeVisible();
  await search.fill('missing');
  await expect(page.getByRole('status').filter({ hasText: 'No recorded decisions' })).toBeVisible();
  await page.getByRole('button', { name: 'Clear search' }).click();
  await expect(page.getByRole('row')).toHaveCount(3);
});

for (const role of ['CHAIR', 'ORGANIZER', 'PLATFORM_ADMIN']) {
  test(`review dossier shows reviewer name and email fallback for ${role}`, async ({ page }) => {
    await mockApi(page, { role });
    await page.goto(`${path}/pending`);
    const dossier = page.getByRole('region', { name: 'Review dossier' });
    await expect(dossier.getByText('Ada Reviewer', { exact: true })).toBeVisible();
    await expect(dossier.getByText('unnamed@example.test', { exact: true })).toBeVisible();
    await expect(dossier.getByText('ada@example.test', { exact: true })).toHaveCount(0);
  });
}

test('a role outside the allowed identity roles does not render reviewer identity', async ({
  page,
}) => {
  await mockApi(page, { role: 'ORG_ADMIN' });
  await page.goto(`${path}/pending`);
  const dossier = page.getByRole('region', { name: 'Review dossier' });
  await expect(dossier.getByText('Reviewer 1', { exact: true })).toBeVisible();
  await expect(dossier.getByText('Ada Reviewer', { exact: true })).toHaveCount(0);
  await expect(dossier.getByText('unnamed@example.test', { exact: true })).toHaveCount(0);
});

test('search and reviewer labels fit desktop and mobile', async ({ page }) => {
  await mockApi(page);
  await page.goto(`${path}/pending`);
  await expect(page.getByText('Ada Reviewer', { exact: true })).toBeVisible();
  for (const [name, width, height] of [
    ['desktop', 1440, 1000],
    ['mobile', 390, 844],
  ] as const) {
    await page.setViewportSize({ width, height });
    await page.getByRole('searchbox', { name: 'Find a paper' }).fill('SYS-B2');
    await expect(
      page.getByRole('heading', { name: 'Privacy in conference workflows' }),
    ).toBeVisible();
    await expect(page.getByText('unnamed@example.test', { exact: true })).toBeVisible();
    // The dashboard scrolls inside main; expand only the screenshot frame to capture the dossier.
    const original = await page.evaluate(() => {
      const main = document.querySelector('main')!;
      const shell = main.parentElement!.parentElement!;
      const state = { style: shell.getAttribute('style'), scrollTop: main.scrollTop };
      main.scrollTop = 0;
      shell.setAttribute('style', 'position:relative;inset:auto;height:auto;min-height:100vh');
      return state;
    });
    try {
      await page.screenshot({ path: `test-results/decisions-${name}.png`, fullPage: true });
    } finally {
      await page.evaluate((state) => {
        const main = document.querySelector('main')!;
        const shell = main.parentElement!.parentElement!;
        if (state.style === null) shell.removeAttribute('style');
        else shell.setAttribute('style', state.style);
        main.scrollTop = state.scrollTop;
      }, original);
    }
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
  }
});

test('decisions warn before recording unreleased reviews and release with the cycle version', async ({
  page,
}) => {
  const fixture = await mockApi(page);
  await page.goto(`${path}/pending`);
  await page.getByRole('radio', { name: /^Accept/ }).click();
  await page.getByRole('button', { name: 'Record accept', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText(
    'Reviews have not been fully released to authors.',
  );
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.getByRole('button', { name: 'Release reviews', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('Committee-only comments remain private.');
  expect(fixture.requests).toHaveLength(0);
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Release reviews', exact: true })
    .click();
  await expect(page.getByText('Reviews released to authors', { exact: true }).last()).toBeVisible();
  expect(fixture.requests[0]!.endpoint).toContain(
    `/papers/${id(10)}/cycles/${id(2000)}/reviews/release`,
  );
  expect(fixture.requests[0]!.body).toEqual({ version: 1, reviewIds: [id(4000), id(4001)] });
  await page.getByRole('button', { name: 'Record accept', exact: true }).click();
  await expect(page.getByRole('dialog')).not.toContainText('Reviews have not been fully released');
  await page.screenshot({ path: '/tmp/decisions-release-desktop.png', fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: '/tmp/decisions-release-mobile.png', fullPage: true });
});

test('chairs can release a selected subset of reviews', async ({ page }) => {
  const fixture = await mockApi(page);
  await page.goto(`${path}/pending`);
  await page.getByRole('button', { name: 'Release reviews', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('checkbox', { name: 'Release R1 (Ada Reviewer)' })).toBeChecked();
  await dialog.getByRole('checkbox', { name: 'Release R2 (unnamed@example.test)' }).uncheck();
  await expect(dialog).toContainText('1 of 2 unreleased submitted reviews selected');
  await dialog.getByRole('button', { name: 'Clear', exact: true }).click();
  await expect(dialog.getByRole('button', { name: 'Release reviews', exact: true })).toBeDisabled();
  await dialog.getByRole('checkbox', { name: 'Release R1 (Ada Reviewer)' }).check();
  await dialog.getByRole('button', { name: 'Release 1 review', exact: true }).click();
  await expect.poll(() => fixture.requests.length).toBe(1);
  expect(fixture.requests[0]!.body).toEqual({ version: 1, reviewIds: [id(4000)] });
});

test('bulk decisions identify the papers with unreleased reviews', async ({ page }) => {
  await mockApi(page);
  await page.goto(`${path}/pending`);
  await page.getByRole('checkbox', { name: 'Select all visible pending papers' }).check();
  await page.getByLabel('Fill blanks with').selectOption('ACCEPT');
  await page.getByRole('button', { name: 'Record 2', exact: true }).click();
  const warning = page.getByRole('dialog').getByRole('alert');
  await expect(warning).toContainText('Reviews have not been fully released');
  await expect(warning).toContainText('SYS-A1');
  await expect(warning).toContainText('SYS-B2');
});

test('recorded decisions allow releasing feedback and warn before sending', async ({ page }) => {
  await mockApi(page);
  await page.goto(`${path}/recorded`);
  await expect(page.getByRole('button', { name: 'Release reviews', exact: true })).toHaveCount(0);
  // The rows arrive after the page does; `.all()` does not wait for them.
  await expect(page.getByRole('button', { name: /^Details for/ }).first()).toBeVisible();
  for (const button of await page.getByRole('button', { name: /^Details for/ }).all())
    await button.click();
  await expect(page.getByRole('button', { name: 'Release reviews', exact: true })).toHaveCount(2);
  await page.getByRole('button', { name: 'Review and send' }).first().click();
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText(
    'Reviews have not been fully released',
  );
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel', exact: true }).click();
  await page.getByRole('button', { name: 'Release reviews', exact: true }).first().click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Release reviews', exact: true })
    .click();
  await expect(page.getByRole('button', { name: 'Release reviews', exact: true })).toHaveCount(1);
});

test('failed release keeps reviews hidden and permits retry', async ({ page }) => {
  await mockApi(page, { failRelease: true });
  await page.goto(`${path}/pending`);
  await page.getByRole('button', { name: 'Release reviews', exact: true }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Release reviews', exact: true })
    .click();
  await expect(page.getByText('Reviews not released to authors', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Release reviews', exact: true })).toBeEnabled();
  await expect(
    page.getByRole('alert').filter({ hasText: 'Review round was modified' }),
  ).toBeVisible();
});

test('missing release status is not treated as released', async ({ page }) => {
  await mockApi(page, { failReleaseStatus: true });
  await page.goto(`${path}/pending`);
  await page.getByRole('radio', { name: /^Accept/ }).click();
  await page.getByRole('button', { name: 'Record accept', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText(
    'Review release status could not be verified.',
  );
});

for (const additionalHidden of [false, true]) {
  test(`a previous release ${additionalHidden ? 'still warns about newly submitted hidden feedback' : 'does not warn when all feedback is visible'}`, async ({
    page,
  }) => {
    await mockApi(page, { reviewsReleased: true, additionalHidden });
    await page.goto(`${path}/pending`);
    await page.getByRole('radio', { name: /^Accept/ }).click();
    await page.getByRole('button', { name: 'Record accept', exact: true }).click();
    await expect(page.getByRole('dialog').getByRole('alert')).toHaveCount(additionalHidden ? 1 : 0);
    if (additionalHidden) {
      await expect(page.getByRole('dialog')).toContainText('Reviews have not been fully released');
      for (const [name, width, height] of [
        ['desktop', 1440, 1000],
        ['mobile', 390, 844],
      ] as const) {
        await page.setViewportSize({ width, height });
        await page.screenshot({ path: `/tmp/decisions-warning-${name}.png`, fullPage: true });
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
        ).toBe(true);
      }
    }
  });
}

test('recorded decisions recognize the combined acceptance email delivery status', async ({
  page,
}) => {
  const fixture = await mockApi(page);
  fixture.logs.push({
    id: id(5010),
    templateKey: 'decision.accepted',
    relatedEntity: 'Decision',
    relatedEntityId: id(3000),
    status: 'SENT',
    queuedAt: '2026-11-04T10:00:00Z',
    sentAt: '2026-11-04T10:01:00Z',
  });
  await page.goto(`${path}/recorded`);
  const row = page
    .getByRole('row')
    .filter({ has: page.getByRole('link', { name: 'Recorded reliable systems', exact: true }) });
  await expect(row.getByText('Sent', { exact: true })).toBeVisible();
  await expect(row.getByRole('button', { name: 'Review and send' })).toHaveCount(0);
});

test('records an unassigned paper without an existing cycle after explicit confirmation', async ({
  page,
}) => {
  const fixture = await mockApi(page, { withoutCycles: true });
  await page.goto(`${path}/pending`);
  await expect(page.getByText('0 of 2 required reviews submitted').first()).toBeVisible();
  await page.getByRole('radio', { name: /^Reject/ }).click();
  await page.getByLabel('Next paper after recording').uncheck();
  await page.getByRole('button', { name: 'Record reject', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('0 of 2 required reviews submitted');
  await page.getByRole('dialog').getByRole('button', { name: 'Confirm and record' }).click();
  await expect(page.getByRole('heading', { name: 'Decision recorded', exact: true })).toBeVisible();
  expect(fixture.requests).toHaveLength(1);
  expect(fixture.requests[0].body.roundId).toBeUndefined();
  expect(fixture.requests[0].body.notify).toBe(false);
});

test('bulk records unassigned papers without requiring a cycle identifier', async ({ page }) => {
  const fixture = await mockApi(page, { withoutCycles: true });
  await page.goto(`${path}/pending`);
  await page.getByRole('checkbox', { name: 'Select all visible pending papers' }).check();
  await page.getByLabel('Fill blanks with').selectOption('REJECT');
  await page.getByRole('button', { name: 'Record 2', exact: true }).click();
  await expect(page.getByRole('dialog')).toContainText('0 of 2 required reviews submitted');
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Record 2 decisions', exact: true })
    .click();
  await expect(page.getByRole('status').filter({ hasText: '2 decisions recorded.' })).toHaveText(
    '2 decisions recorded. No decision emails sent.',
  );
  expect(fixture.requests).toHaveLength(1);
  expect(fixture.requests[0].endpoint).toBe(`/conferences/${conferenceId}/decisions/bulk`);
  expect(fixture.requests[0].body.notify).toBe(false);
});

test('pending decisions use one-click queue filters and link to the submission', async ({
  page,
}) => {
  await mockApi(page);
  await page.goto(`${path}/pending`);
  const filters = page.getByRole('group', { name: 'Paper queue' });
  await expect(filters.getByRole('button', { name: 'All 2' })).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await expect(filters.getByRole('button', { name: 'Ready 1' })).toBeVisible();
  await expect(filters.getByRole('button', { name: 'Awaiting reviews 1' })).toBeVisible();
  await expect(filters.getByRole('button', { name: 'Drafted 0' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open submission' })).toHaveAttribute(
    'href',
    `/dashboard/conferences/${conferenceId}/submissions/${id(10)}`,
  );
  await expect(page.getByRole('button', { name: 'View PDF' })).toBeVisible();
});

test('unsent decisions can be selected and sent together after one confirmation', async ({
  page,
}) => {
  const fixture = await mockApi(page);
  await page.goto(`${path}/recorded`);
  await expect(page.getByText('2 decisions not yet sent to authors.')).toBeVisible();
  await page.getByRole('button', { name: 'Select all unsent' }).click();
  await page.getByRole('button', { name: 'Send 2 decision emails' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('REC-C3 · Recorded reliable systems');
  await expect(dialog).toContainText('REC-D4 · Recorded privacy workflows');
  expect(fixture.requests).toHaveLength(0);
  await dialog.getByRole('button', { name: 'Send 2 emails', exact: true }).click();
  await expect(page.getByRole('table').getByText('Queued', { exact: true })).toHaveCount(2);
  const notified = fixture.requests.filter((request) => request.endpoint.endsWith('/notify'));
  expect(notified.map((request) => request.body.paperIds)).toEqual([[id(12)], [id(13)]]);
  expect(notified[0]!.endpoint).toContain(id(2002));
  expect(notified[1]!.endpoint).toContain(id(2003));
  await expect(page.getByRole('button', { name: /^Send \d+ decision/ })).toHaveCount(0);
});

test('recorded decision details show reviews and allow editing an unsent message', async ({
  page,
}) => {
  const fixture = await mockApi(page);
  await page.goto(`${path}/recorded`);
  await page.getByRole('button', { name: 'Details for Recorded reliable systems' }).click();
  const details = page.locator(`#decision-details-${id(3000)}`);
  await expect(details.getByText('1 Accept · 1 Weak accept')).toBeVisible();
  await expect(details.getByText('Ada Reviewer')).toBeVisible();
  await details.getByText('Criterion scores').click();
  await expect(details.getByRole('cell', { name: 'originality', exact: true })).toBeVisible();
  await details.getByRole('button', { name: 'Edit message' }).click();
  await details.getByRole('textbox', { name: 'Message to authors' }).fill('Fix the references.');
  await details.getByRole('button', { name: 'Save message' }).click();
  await expect(details.getByText('Fix the references.', { exact: true })).toBeVisible();
  const patch = fixture.requests.find((request) => request.endpoint.endsWith(id(3000)))!;
  expect(patch.body).toEqual({ rationale: 'Fix the references.', version: 1 });
});

test('a sent decision shows its message read-only', async ({ page }) => {
  const fixture = await mockApi(page);
  fixture.decisions[0]!.notifiedAt = '2026-10-20T10:01:00Z';
  fixture.logs.push({
    id: id(5001),
    relatedEntity: 'Decision',
    relatedEntityId: id(3000),
    status: 'SENT',
    queuedAt: '2026-10-20T10:00:00Z',
    sentAt: '2026-10-20T10:01:00Z',
  });
  await page.goto(`${path}/recorded`);
  await page.getByRole('button', { name: 'Details for Recorded reliable systems' }).click();
  const details = page.locator(`#decision-details-${id(3000)}`);
  await expect(details.getByText('Ready for publication', { exact: true })).toBeVisible();
  await expect(details.getByRole('button', { name: 'Edit message' })).toHaveCount(0);
  await expect(details.getByText('Already sent to the author')).toBeVisible();
});

test('recorded decisions become cards on a phone without horizontal scrolling', async ({
  page,
}) => {
  await mockApi(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${path}/recorded`);
  await expect(page.getByRole('link', { name: 'Recorded reliable systems' })).toBeVisible();
  await expect(page.getByRole('table')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Review and send' })).toHaveCount(2);
  await page.getByRole('button', { name: 'Details for Recorded reliable systems' }).click();
  await expect(page.getByText('Reviews and scores')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  );
});
