import { describe, expect, it } from 'vitest';
import {
  canSend,
  emailState,
  inPendingQueue,
  pendingPapers,
  pruneDrafts,
  readDrafts,
  recommendationCounts,
  type Decision,
  type EmailLog,
  type PaperReview,
  type Progress,
} from './decisions';

const row = (over: Partial<Progress>): Progress =>
  ({
    paperId: 'p1',
    paperTitle: 'A paper',
    paperStatus: 'UNDER_REVIEW',
    paperVersion: 1,
    cycleId: 'c1',
    roundNumber: 1,
    cycleVersion: 1,
    assignmentCount: 2,
    submittedReviewCount: 2,
    reviewsReleasedAt: null,
    warning: null,
    ...over,
  }) as Progress;
const decision = (over: Partial<Decision>): Decision =>
  ({
    id: 'd1',
    paperId: 'p1',
    roundId: 'c1',
    outcome: 'ACCEPT',
    notifiedAt: null,
    ...over,
  }) as Decision;
const log = (over: Partial<EmailLog>): EmailLog =>
  ({
    id: 'l1',
    relatedEntity: 'Decision',
    relatedEntityId: 'd1',
    status: 'SENT',
    queuedAt: '2026-01-01T00:00:00.000Z',
    ...over,
  }) as EmailLog;

describe('pending papers', () => {
  it('leaves out papers decided in their current cycle, and keeps those decided only earlier', () => {
    const rows = [
      row({}),
      row({ paperId: 'p2', cycleId: 'c2' }),
      row({ paperId: 'p3', paperStatus: 'ACCEPTED' }),
    ];
    const pending = pendingPapers(rows, [
      decision({}),
      decision({ id: 'd2', paperId: 'p2', roundId: 'old' }),
    ]);
    expect(pending.map((item) => item.paperId)).toEqual(['p2']);
  });

  it('sorts into queues by reviews in and by draft', () => {
    const short = row({ submittedReviewCount: 1 });
    expect(inPendingQueue('READY', short, 2, {})).toBe(false);
    expect(inPendingQueue('AWAITING', short, 2, {})).toBe(true);
    expect(inPendingQueue('READY', row({ cycleId: null }), 2, {})).toBe(false);
    expect(
      inPendingQueue('DRAFTED', short, 2, {
        p1: { outcome: null, message: ' note ', cycleId: 'c1' },
      }),
    ).toBe(true);
  });
});

describe('drafts', () => {
  it('reads only what is a draft', () => {
    expect(readDrafts('not json')).toEqual({});
    expect(readDrafts(JSON.stringify({ p1: { outcome: 'MAYBE', message: 4 } }))).toEqual({
      p1: { outcome: null, message: '', cycleId: null },
    });
  });

  it('drops a draft once the paper is decided or its cycle has changed', () => {
    const drafts = {
      p1: { outcome: 'ACCEPT' as const, message: '', cycleId: 'c1' },
      p2: { outcome: 'REJECT' as const, message: '', cycleId: 'old' },
      p3: { outcome: 'REJECT' as const, message: '', cycleId: 'c3' },
    };
    expect(
      Object.keys(pruneDrafts(drafts, [row({}), row({ paperId: 'p2', cycleId: 'c2' })])),
    ).toEqual(['p1']);
  });
});

describe('the decision email', () => {
  it('follows the latest log, then the sent date', () => {
    expect(emailState(decision({}), [])).toBe('NOT_SENT');
    expect(emailState(decision({ notifiedAt: '2026-01-01T00:00:00.000Z' }), [])).toBe(
      'UNCONFIRMED',
    );
    expect(
      emailState(decision({}), [
        log({ status: 'FAILED' }),
        log({ id: 'l2', status: 'SENT', queuedAt: '2026-01-02T00:00:00.000Z' }),
      ]),
    ).toBe('SENT');
    expect(emailState(decision({}), [log({ relatedEntityId: 'other' })])).toBe('NOT_SENT');
  });

  it('offers nothing to send when the log could not be read', () => {
    expect(emailState(decision({}), null)).toBe('UNKNOWN');
    expect(canSend('UNKNOWN', true)).toBe(false);
    expect(canSend('FAILED', true)).toBe(true);
    expect(canSend('NOT_SENT', false)).toBe(false);
  });
});

describe('recommendations', () => {
  it('counts submitted reviews only', () => {
    const review = (recommendation: string, submitted = true) =>
      ({
        recommendation,
        submittedAt: submitted ? '2026-01-01T00:00:00.000Z' : null,
      }) as PaperReview;
    expect(
      recommendationCounts([review('ACCEPT'), review('WEAK_ACCEPT'), review('REJECT', false)]),
    ).toBe('1 Accept · 1 Weak accept');
  });
});
