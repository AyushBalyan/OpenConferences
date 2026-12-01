import { describe, expect, it } from 'vitest';
import { dueIn, inOrder, isToDo, reviewState, type Assignment } from './reviewing';

const NOW = new Date('2026-12-01T12:00:00Z');

function assignment(over: Partial<Assignment> & { id: string }): Assignment {
  return {
    status: 'ASSIGNED',
    dueAt: '2026-12-10T12:00:00Z',
    reviewStage: 'IN_REVIEW',
    review: null,
    updatedAt: '2026-11-20T00:00:00Z',
    ...over,
  } as Assignment;
}

const review = (over: Record<string, unknown>) => ({ id: 'r', ...over }) as Assignment['review'];

describe('how far a review has got', () => {
  it('tells not started, draft, submitted and changes not sent apart', () => {
    expect(reviewState(assignment({ id: 'a' }))).toBe('not-started');
    // Before anything is saved the API sends a blank review with no id.
    expect(reviewState(assignment({ id: 'a', review: review({ id: '' }) }))).toBe('not-started');
    expect(reviewState(assignment({ id: 'a', review: review({ submittedAt: null }) }))).toBe(
      'draft',
    );
    const sent = review({ submittedAt: '2026-11-25T00:00:00Z' });
    expect(reviewState(assignment({ id: 'a', review: sent }))).toBe('submitted');
    expect(reviewState(assignment({ id: 'a', review: { ...sent!, hasPendingEdit: true } }))).toBe(
      'changes-not-sent',
    );
  });

  it('is closed when the paper was decided before the review was sent', () => {
    const decided = assignment({ id: 'a', reviewStage: 'DECIDED' });
    expect(reviewState(decided)).toBe('closed');
    expect(isToDo(decided)).toBe(false);
    expect(isToDo(assignment({ id: 'a' }))).toBe(true);
  });
});

describe('when a review is due', () => {
  it('says overdue, today, soon or the number of days', () => {
    expect(dueIn('2026-11-28T12:00:00Z', NOW)).toMatchObject({
      label: '3 days overdue',
      tone: 'late',
    });
    expect(dueIn('2026-11-30T13:00:00Z', NOW)?.label).toBe('1 day overdue');
    expect(dueIn('2026-12-01T12:00:00Z', NOW)).toMatchObject({
      label: 'Due today',
      tone: 'attention',
    });
    expect(dueIn('2026-12-02T14:00:00Z', NOW)).toMatchObject({
      label: '1 day left',
      tone: 'attention',
    });
    expect(dueIn('2026-12-11T12:00:00Z', NOW)).toMatchObject({
      label: '10 days left',
      tone: 'neutral',
    });
    expect(dueIn(null, NOW)).toBeNull();
  });
});

describe('the order of My reviews', () => {
  it('puts what is still to do first, soonest due at the top, then what was sent, newest first', () => {
    const list = inOrder([
      assignment({ id: 'sent-old', review: review({ submittedAt: '2026-11-10T00:00:00Z' }) }),
      assignment({ id: 'later', dueAt: '2026-12-20T00:00:00Z' }),
      assignment({ id: 'sent-new', review: review({ submittedAt: '2026-11-28T00:00:00Z' }) }),
      assignment({ id: 'overdue', dueAt: '2026-11-25T00:00:00Z' }),
      assignment({ id: 'draft-soon', dueAt: '2026-12-03T00:00:00Z', review: review({}) }),
    ]);
    expect(list.map((item) => item.id)).toEqual([
      'overdue',
      'draft-soon',
      'later',
      'sent-new',
      'sent-old',
    ]);
  });
});
