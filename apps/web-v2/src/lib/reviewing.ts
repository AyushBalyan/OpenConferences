import type { z } from 'zod';
import type { myAssignmentItemSchema, reviewSchema } from '@openconferences/schemas';

export type Assignment = z.infer<typeof myAssignmentItemSchema>;
export type Review = z.infer<typeof reviewSchema>;

const DAY_MS = 86_400_000;

export type ReviewState =
  | 'not-started'
  | 'draft'
  | 'submitted'
  | 'changes-not-sent' // submitted, then edited; the edit is not sent yet
  | 'closed'; // the paper was decided before a review was submitted

/** How far a reviewer has got with one paper. */
export function reviewState(assignment: Assignment): ReviewState {
  const review = assignment.review ?? null;
  if (review?.submittedAt) return review.hasPendingEdit ? 'changes-not-sent' : 'submitted';
  if (assignment.reviewStage === 'DECIDED' || assignment.reviewStage === 'REVISION_REQUESTED')
    return 'closed';
  return review && review.id ? 'draft' : 'not-started';
}

/** True while the reviewer still has to do something for the paper. */
export function isToDo(assignment: Assignment): boolean {
  const state = reviewState(assignment);
  return state === 'not-started' || state === 'draft';
}

export interface Due {
  /** Whole days until the date; negative once it has passed. */
  days: number;
  label: string;
  tone: 'late' | 'attention' | 'neutral';
}

/** How soon a review is due, in words. The one rule the list and the form share. */
export function dueIn(dueAt: string | null, now: Date): Due | null {
  if (!dueAt) return null;
  const left = new Date(dueAt).getTime() - now.getTime();
  // A date that has passed is overdue at once, not "due today" until a full day has gone by.
  const days = left < 0 ? -Math.ceil(-left / DAY_MS) : Math.floor(left / DAY_MS);
  if (days < 0) {
    const late = -days;
    return { days, label: `${late} ${late === 1 ? 'day' : 'days'} overdue`, tone: 'late' };
  }
  if (days === 0) return { days, label: 'Due today', tone: 'attention' };
  if (days <= 3)
    return { days, label: `${days} ${days === 1 ? 'day' : 'days'} left`, tone: 'attention' };
  return { days, label: `${days} days left`, tone: 'neutral' };
}

/** What is still to do first, soonest due at the top; then the rest, newest first. */
export function inOrder(assignments: ReadonlyArray<Assignment>): Assignment[] {
  const time = (iso: string | null | undefined) =>
    iso ? new Date(iso).getTime() : Number.POSITIVE_INFINITY;
  return [...assignments].sort((a, b) => {
    const [first, second] = [isToDo(a), isToDo(b)];
    if (first !== second) return first ? -1 : 1;
    if (first) return time(a.dueAt) - time(b.dueAt);
    return time(b.review?.submittedAt ?? b.updatedAt) - time(a.review?.submittedAt ?? a.updatedAt);
  });
}

export const RECOMMENDATIONS = [
  ['STRONG_ACCEPT', 'Strong accept'],
  ['ACCEPT', 'Accept'],
  ['WEAK_ACCEPT', 'Weak accept'],
  ['BORDERLINE', 'Borderline'],
  ['WEAK_REJECT', 'Weak reject'],
  ['REJECT', 'Reject'],
  ['STRONG_REJECT', 'Strong reject'],
] as const;

export type Recommendation = (typeof RECOMMENDATIONS)[number][0];

/** What the reviewer has entered, as the form holds it. */
export interface Answers {
  scores: Record<string, number>;
  recommendation: Recommendation | null;
  confidence: number | null;
  commentsToAuthors: string;
  commentsToChairs: string;
}

export function answersOf(review: Review): Answers {
  return {
    scores: { ...review.scores },
    recommendation: review.recommendation,
    confidence: review.confidence,
    commentsToAuthors: review.commentsToAuthors ?? '',
    commentsToChairs: review.commentsToChairs ?? '',
  };
}

export function sameAnswers(a: Answers, b: Answers): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}
