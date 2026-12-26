import { describe, expect, it } from 'vitest';
import {
  PAPER_QUEUES,
  REVIEWER_QUEUES,
  addToDraft,
  draftWarnings,
  groupDraft,
  workloadWords,
  removeFromDraft,
  squaresFor,
  squaresInWords,
  standing,
  type Assignment,
  type DraftItem,
  type PaperRow,
  type ReviewerRow,
} from './workspace';

const NOW = new Date('2026-12-01T12:00:00Z');

const assignment = (over: Partial<Assignment>): Assignment =>
  ({
    id: 'a',
    status: 'ASSIGNED',
    reviewProgress: 'NOT_STARTED',
    overdue: false,
    dueAt: '2026-12-10T00:00:00Z',
    ...over,
  }) as Assignment;

const paper = (over: Partial<PaperRow>): PaperRow =>
  ({
    paperId: 'p',
    paperTitle: 'A paper',
    isCurrentCycle: true,
    assignments: [],
    needsReviewers: false,
    overdueReviewCount: 0,
    declinedCount: 0,
    readyForDecision: false,
    ...over,
  }) as PaperRow;

const reviewer = (over: Partial<ReviewerRow>): ReviewerRow =>
  ({
    userId: 'r',
    name: 'Rana',
    assigned: 0,
    remaining: 0,
    overdue: 0,
    dueSoon: 0,
    allSubmitted: false,
    ...over,
  }) as ReviewerRow;

const item = (paperId: string, reviewerUserId: string, reviewerName = 'Rana'): DraftItem => ({
  paperId,
  paperTitle: `Paper ${paperId}`,
  submissionNumber: null,
  reviewerUserId,
  reviewerName,
});

describe('the squares beside a paper', () => {
  it('shows each review, then the draft, then who is still missing', () => {
    const row = paper({
      assignments: [
        assignment({ id: '1', overdue: true }),
        assignment({ id: '2', reviewProgress: 'SUBMITTED', status: 'COMPLETED' }),
        assignment({ id: '3', status: 'REPLACED' }),
        assignment({ id: '4', status: 'DECLINED', declinedAt: '2026-11-30T00:00:00Z' }),
      ],
    });
    expect(squaresFor(row, 3, 0)).toEqual(['in', 'overdue', 'empty']);
    expect(squaresFor(row, 3, 1)).toEqual(['in', 'overdue', 'draft']);
    expect(squaresFor(paper({}), 2, 0)).toEqual(['empty', 'empty']);
    expect(squaresInWords(['in', 'overdue', 'empty', 'empty'])).toBe(
      '1 review in, 1 overdue, 2 nobody yet',
    );
  });
});

describe('the queues', () => {
  it('sorts papers by what they need', () => {
    expect(PAPER_QUEUES.NEEDS_REVIEWERS.has(paper({ needsReviewers: true }))).toBe(true);
    expect(PAPER_QUEUES.OVERDUE.has(paper({ overdueReviewCount: 2 }))).toBe(true);
    expect(PAPER_QUEUES.DECLINED.has(paper({ declinedCount: 1 }))).toBe(true);
    expect(PAPER_QUEUES.DECLINED.has(paper({}))).toBe(false);
    expect(PAPER_QUEUES.READY_TO_DECIDE.has(paper({ readyForDecision: true }))).toBe(true);
  });

  it('sorts reviewers by their load', () => {
    expect(REVIEWER_QUEUES.NO_PAPERS.has(reviewer({}))).toBe(true);
    expect(REVIEWER_QUEUES.OUTSTANDING.has(reviewer({ assigned: 2, remaining: 1 }))).toBe(true);
    expect(REVIEWER_QUEUES.DUE_SOON.has(reviewer({ dueSoon: 1 }))).toBe(true);
    expect(REVIEWER_QUEUES.ALL_SUBMITTED.has(reviewer({ assigned: 2, allSubmitted: true }))).toBe(
      true,
    );
  });
});

describe('the draft', () => {
  it('holds each reviewer once per paper, and lets a row go', () => {
    let draft = addToDraft([], item('p1', 'r1'));
    draft = addToDraft(draft, item('p1', 'r1'));
    draft = addToDraft(draft, item('p2', 'r1'));
    expect(draft).toHaveLength(2);
    expect(removeFromDraft(draft, { paperId: 'p1', reviewerUserId: 'r1' })).toEqual([
      item('p2', 'r1'),
    ]);
  });

  it("says a reviewer's load before and after in plain words", () => {
    expect(workloadWords(0, 1)).toBe('Has no papers to review yet. This gives them 1.');
    expect(workloadWords(1, 2)).toBe('Has 1 paper to review. This gives them 1 more, 2 in all.');
    expect(workloadWords(3, 5)).toBe('Has 3 papers to review. This gives them 2 more, 5 in all.');
    expect(workloadWords(3, 3)).toBe('Has 3 papers to review.');
  });

  it('is listed by reviewer with their papers before and after', () => {
    const groups = groupDraft(
      [item('p1', 'r1'), item('p2', 'r1'), item('p1', 'r2', 'Ade')],
      [reviewer({ userId: 'r1', assigned: 3 })],
    );
    expect(groups.map((group) => [group.reviewerName, group.before, group.after])).toEqual([
      ['Ade', 0, 1],
      ['Rana', 3, 5],
    ]);
  });

  it('warns about a reviewer who is already late and a paper that would still be short', () => {
    const warnings = draftWarnings(
      [item('p1', 'r1')],
      [paper({ paperId: 'p1', paperTitle: 'Tide gauges' })],
      [reviewer({ userId: 'r1', overdue: 2 })],
      3,
    );
    expect(warnings).toEqual([
      'Rana already has 2 overdue reviews.',
      '“Tide gauges” would still have 1 of the 3 reviewers it needs.',
    ]);
    expect(
      draftWarnings(
        [item('p1', 'r1')],
        [paper({ paperId: 'p1' })],
        [reviewer({ userId: 'r1' })],
        1,
      ),
    ).toEqual([]);
  });
});

describe('how a reviewer stands on a paper', () => {
  it('uses one wording everywhere', () => {
    expect(standing(assignment({}), NOW).label).toBe('Not started');
    expect(standing(assignment({ reviewProgress: 'DRAFT' }), NOW).label).toBe('Draft saved');
    expect(standing(assignment({ reviewProgress: 'SUBMITTED' }), NOW).label).toBe('Submitted');
    expect(standing(assignment({ overdue: true, dueAt: '2026-11-28T12:00:00Z' }), NOW).label).toBe(
      'Overdue by 3 days',
    );
    expect(
      standing(assignment({ status: 'DECLINED', declinedAt: '2026-11-30T00:00:00Z' }), NOW).label,
    ).toBe('Declined');
    expect(standing(assignment({ status: 'REPLACED' }), NOW).label).toBe('Released');
  });
});
