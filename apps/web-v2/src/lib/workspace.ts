import type { z } from 'zod';
import type { reviewLedgerPaperSchema, reviewerWorkloadSchema } from '@openconferences/schemas';

/**
 * The reviewer assignment workspace (decision D21,
 * docs/redesign/ASSIGNMENT_WORKSPACE.md): its queues, the squares that show a
 * paper's reviews, and the draft that collects assignments before they are saved.
 */

export type PaperRow = z.infer<typeof reviewLedgerPaperSchema>;
export type Assignment = PaperRow['assignments'][number];
export type ReviewerRow = z.infer<typeof reviewerWorkloadSchema>;

/** A reviewer's own "I cannot review this", as opposed to a paper's withdrawal. */
export function isDeclined(assignment: Assignment): boolean {
  return assignment.status === 'DECLINED' && Boolean(assignment.declinedAt);
}

/** Someone who is on the paper now: not released, replaced or declined. */
export function isActive(assignment: Assignment): boolean {
  return assignment.status !== 'REPLACED' && assignment.status !== 'DECLINED';
}

export type PaperQueue = 'ALL' | 'NEEDS_REVIEWERS' | 'OVERDUE' | 'DECLINED' | 'READY_TO_DECIDE';

export const PAPER_QUEUES: Record<PaperQueue, { label: string; has: (row: PaperRow) => boolean }> =
  {
    ALL: { label: 'All', has: () => true },
    NEEDS_REVIEWERS: { label: 'Needs reviewers', has: (row) => row.needsReviewers },
    OVERDUE: { label: 'Overdue', has: (row) => row.overdueReviewCount > 0 },
    DECLINED: { label: 'Declined', has: (row) => (row.declinedCount ?? 0) > 0 },
    READY_TO_DECIDE: { label: 'Ready to decide', has: (row) => row.readyForDecision },
  };

export type ReviewerQueue =
  'ALL' | 'OVERDUE' | 'OUTSTANDING' | 'DUE_SOON' | 'ALL_SUBMITTED' | 'NO_PAPERS';

export const REVIEWER_QUEUES: Record<
  ReviewerQueue,
  { label: string; has: (row: ReviewerRow) => boolean }
> = {
  ALL: { label: 'All', has: () => true },
  OVERDUE: { label: 'Overdue', has: (row) => row.overdue > 0 },
  OUTSTANDING: { label: 'Has outstanding', has: (row) => row.remaining > 0 },
  DUE_SOON: { label: 'Due in 3 days', has: (row) => row.dueSoon > 0 },
  ALL_SUBMITTED: { label: 'All submitted', has: (row) => row.allSubmitted },
  NO_PAPERS: { label: 'No papers', has: (row) => row.assigned === 0 },
};

export type Square = 'in' | 'waiting' | 'overdue' | 'draft' | 'empty';

/**
 * One square per review a paper has or still needs: in, waiting, overdue, in
 * your draft, and nobody yet up to the number the paper needs.
 */
export function squaresFor(row: PaperRow, minimum: number, inDraft: number): Square[] {
  const squares: Square[] = row.assignments
    .filter(isActive)
    .map((assignment) =>
      assignment.reviewProgress === 'SUBMITTED' ? 'in' : assignment.overdue ? 'overdue' : 'waiting',
    );
  for (let index = 0; index < inDraft; index += 1) squares.push('draft');
  while (squares.length < minimum) squares.push('empty');
  const order: Square[] = ['in', 'waiting', 'overdue', 'draft', 'empty'];
  return squares.sort((a, b) => order.indexOf(a) - order.indexOf(b));
}

export const SQUARE_WORDS: Record<Square, string> = {
  in: 'review in',
  waiting: 'waiting',
  overdue: 'overdue',
  draft: 'in your draft',
  empty: 'nobody yet',
};

/** What the squares say, for someone who cannot see them. */
export function squaresInWords(squares: ReadonlyArray<Square>): string {
  const counts = new Map<Square, number>();
  for (const square of squares) counts.set(square, (counts.get(square) ?? 0) + 1);
  return [...counts.entries()]
    .map(([square, count]) => `${count} ${SQUARE_WORDS[square]}`)
    .join(', ');
}

/** One assignment that is collected but not saved. */
export interface DraftItem {
  paperId: string;
  paperTitle: string;
  submissionNumber: string | null;
  reviewerUserId: string;
  reviewerName: string;
  /** A date of its own; without one the conference's usual date applies. */
  dueAt?: string;
}

export function draftKey(item: Pick<DraftItem, 'paperId' | 'reviewerUserId'>): string {
  return `${item.paperId}:${item.reviewerUserId}`;
}

export function addToDraft(draft: ReadonlyArray<DraftItem>, item: DraftItem): DraftItem[] {
  return draft.some((existing) => draftKey(existing) === draftKey(item))
    ? [...draft]
    : [...draft, item];
}

export function removeFromDraft(
  draft: ReadonlyArray<DraftItem>,
  item: Pick<DraftItem, 'paperId' | 'reviewerUserId'>,
): DraftItem[] {
  return draft.filter((existing) => draftKey(existing) !== draftKey(item));
}

export interface DraftGroup {
  reviewerUserId: string;
  reviewerName: string;
  /** Their address, to tell two people of one name apart. Null when the list does not have them. */
  reviewerEmail: string | null;
  /** Papers the reviewer holds now, and would hold once the draft is confirmed. */
  before: number;
  after: number;
  overdue: number;
  items: DraftItem[];
}

/**
 * A reviewer's load in words, before and after the draft: "Has 3 papers to
 * review. This gives them 1 more, 4 in all."
 */
export function workloadWords(before: number, after: number): string {
  const added = after - before;
  const has =
    before === 0
      ? 'Has no papers to review yet.'
      : `Has ${before} ${before === 1 ? 'paper' : 'papers'} to review.`;
  if (added <= 0) return has;
  return before === 0
    ? `${has} This gives them ${added}.`
    : `${has} This gives them ${added} more, ${after} in all.`;
}

/** The draft by reviewer, with each reviewer's number of papers before and after. */
export function groupDraft(
  draft: ReadonlyArray<DraftItem>,
  reviewers: ReadonlyArray<ReviewerRow>,
): DraftGroup[] {
  const groups = new Map<string, DraftGroup>();
  for (const item of draft) {
    const known = reviewers.find((reviewer) => reviewer.userId === item.reviewerUserId);
    const group = groups.get(item.reviewerUserId) ?? {
      reviewerUserId: item.reviewerUserId,
      reviewerName: item.reviewerName,
      reviewerEmail: known?.email ?? null,
      before: known?.assigned ?? 0,
      after: known?.assigned ?? 0,
      overdue: known?.overdue ?? 0,
      items: [],
    };
    group.items.push(item);
    group.after += 1;
    groups.set(item.reviewerUserId, group);
  }
  return [...groups.values()].sort((a, b) => a.reviewerName.localeCompare(b.reviewerName));
}

/** What is worth a look before confirming: late reviewers, and papers that would still be short. */
export function draftWarnings(
  draft: ReadonlyArray<DraftItem>,
  rows: ReadonlyArray<PaperRow>,
  reviewers: ReadonlyArray<ReviewerRow>,
  minimum: number,
): string[] {
  const warnings: string[] = [];
  for (const group of groupDraft(draft, reviewers)) {
    if (group.overdue > 0)
      warnings.push(
        `${group.reviewerName} already has ${group.overdue} overdue ${group.overdue === 1 ? 'review' : 'reviews'}.`,
      );
  }
  const perPaper = new Map<string, number>();
  for (const item of draft) perPaper.set(item.paperId, (perPaper.get(item.paperId) ?? 0) + 1);
  for (const [paperId, added] of perPaper) {
    const row = rows.find((candidate) => candidate.paperId === paperId && candidate.isCurrentCycle);
    if (!row) continue;
    const total = row.assignments.filter(isActive).length + added;
    if (total < minimum)
      warnings.push(
        `“${row.paperTitle}” would still have ${total} of the ${minimum} reviewers it needs.`,
      );
  }
  return warnings;
}

/** How one reviewer on a paper stands, in the words the workspace uses everywhere. */
export function standing(
  assignment: Assignment,
  now: Date,
): { label: string; tone: 'good' | 'late' | 'neutral' | 'action' } {
  if (isDeclined(assignment)) return { label: 'Declined', tone: 'late' };
  if (assignment.status === 'REPLACED') return { label: 'Released', tone: 'neutral' };
  if (assignment.reviewProgress === 'SUBMITTED') return { label: 'Submitted', tone: 'good' };
  if (assignment.overdue && assignment.dueAt) {
    const days = Math.max(
      1,
      Math.ceil((now.getTime() - new Date(assignment.dueAt).getTime()) / 86_400_000),
    );
    return { label: `Overdue by ${days} ${days === 1 ? 'day' : 'days'}`, tone: 'late' };
  }
  return assignment.reviewProgress === 'DRAFT'
    ? { label: 'Draft saved', tone: 'action' }
    : { label: 'Not started', tone: 'neutral' };
}
