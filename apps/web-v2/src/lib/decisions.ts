import type { z } from 'zod';
import type {
  decisionListSchema,
  notificationLogSchema,
  paperReviewProgressSchema,
  reviewSchema,
} from '@openconferences/schemas';

export type Decision = z.infer<typeof decisionListSchema>['data'][number];
export type Progress = z.infer<typeof paperReviewProgressSchema>;
export type EmailLog = z.infer<typeof notificationLogSchema>;
export type PaperReview = z.infer<typeof reviewSchema>;
export type Outcome = Decision['outcome'];

/** The four outcomes, in the order they are offered, each with what happens next. */
export const OUTCOMES: ReadonlyArray<{ key: Outcome; label: string; next: string }> = [
  { key: 'ACCEPT', label: 'Accept', next: 'The paper goes on to its final version.' },
  {
    key: 'MINOR_REVISION',
    label: 'Minor revision',
    next: 'The authors make small changes, then a light re-check.',
  },
  {
    key: 'MAJOR_REVISION',
    label: 'Major revision',
    next: 'The authors rework the paper, then it is reviewed again.',
  },
  { key: 'REJECT', label: 'Reject', next: 'The paper does not go further.' },
];

export function outcomeLabel(outcome: Outcome): string {
  return OUTCOMES.find((option) => option.key === outcome)?.label ?? outcome;
}

export function outcomeTone(outcome: Outcome): 'good' | 'late' | 'attention' {
  return outcome === 'ACCEPT' ? 'good' : outcome === 'REJECT' ? 'late' : 'attention';
}

/** A paper waits for a decision while it is under review and its current cycle has none. */
export function pendingPapers(
  progress: ReadonlyArray<Progress>,
  decisions: ReadonlyArray<Decision>,
): Progress[] {
  return progress.filter(
    (row) =>
      row.paperStatus === 'UNDER_REVIEW' &&
      !decisions.some(
        (decision) => decision.paperId === row.paperId && decision.roundId === row.cycleId,
      ),
  );
}

export function isReady(row: Progress, minimum: number): boolean {
  return row.cycleId !== null && row.submittedReviewCount >= minimum;
}

export interface DecisionDraft {
  outcome: Outcome | null;
  message: string;
  /** The review cycle the draft was written for; a draft for an earlier cycle is dropped. */
  cycleId: string | null;
}
export type Drafts = Record<string, DecisionDraft>;

export function hasDraft(draft: DecisionDraft | undefined): boolean {
  return Boolean(draft && (draft.outcome || draft.message.trim()));
}

/** Keeps only the drafts whose paper still waits, in the cycle the draft was written for. */
export function pruneDrafts(drafts: Drafts, pending: ReadonlyArray<Progress>): Drafts {
  const kept: Drafts = {};
  for (const row of pending) {
    const draft = drafts[row.paperId];
    if (draft && draft.cycleId === row.cycleId && hasDraft(draft)) kept[row.paperId] = draft;
  }
  return kept;
}

/** Reads drafts kept in the browser, ignoring anything that is not one. */
export function readDrafts(text: string | null): Drafts {
  if (!text) return {};
  try {
    const parsed: unknown = JSON.parse(text);
    if (!parsed || typeof parsed !== 'object') return {};
    const drafts: Drafts = {};
    for (const [paperId, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (!value || typeof value !== 'object') continue;
      const { outcome, message, cycleId } = value as Record<string, unknown>;
      drafts[paperId] = {
        outcome: OUTCOMES.some((option) => option.key === outcome) ? (outcome as Outcome) : null,
        message: typeof message === 'string' ? message : '',
        cycleId: typeof cycleId === 'string' ? cycleId : null,
      };
    }
    return drafts;
  } catch {
    return {};
  }
}

export type PendingQueue = 'ALL' | 'READY' | 'AWAITING' | 'DRAFTED';
export const PENDING_QUEUES: Record<PendingQueue, string> = {
  ALL: 'All',
  READY: 'Ready',
  AWAITING: 'Awaiting reviews',
  DRAFTED: 'Drafted',
};

export function inPendingQueue(
  queue: PendingQueue,
  row: Progress,
  minimum: number,
  drafts: Drafts,
): boolean {
  if (queue === 'READY') return isReady(row, minimum);
  if (queue === 'AWAITING') return !isReady(row, minimum);
  if (queue === 'DRAFTED') return hasDraft(drafts[row.paperId]);
  return true;
}

export type EmailState =
  'NOT_SENT' | 'QUEUED' | 'SENT' | 'FAILED' | 'BOUNCED' | 'UNCONFIRMED' | 'UNKNOWN';

export const EMAIL_STATES: Record<EmailState, string> = {
  NOT_SENT: 'Not sent',
  QUEUED: 'Queued',
  SENT: 'Sent',
  FAILED: 'Failed',
  BOUNCED: 'Bounced',
  UNCONFIRMED: 'Sent, delivery not confirmed',
  UNKNOWN: 'Status unavailable',
};

/** The latest email about a decision, if the log has one. */
export function latestLog(decision: Decision, logs: ReadonlyArray<EmailLog>): EmailLog | undefined {
  return logs
    .filter((log) => log.relatedEntity === 'Decision' && log.relatedEntityId === decision.id)
    .sort((a, b) => b.queuedAt.localeCompare(a.queuedAt))[0];
}

/**
 * Where a decision's email stands. The email log is the evidence; when it
 * could not be read the state is unknown, and nothing is offered for sending
 * so that no author is emailed twice.
 */
export function emailState(decision: Decision, logs: ReadonlyArray<EmailLog> | null): EmailState {
  if (logs === null) return 'UNKNOWN';
  const log = latestLog(decision, logs);
  if (log) {
    if (log.status === 'QUEUED' || log.status === 'SENT') return log.status;
    if (log.status === 'FAILED' || log.status === 'BOUNCED') return log.status;
  }
  return decision.notifiedAt ? 'UNCONFIRMED' : 'NOT_SENT';
}

/** Only the decision of a paper's current cycle can still be sent or changed. */
export function isCurrent(decision: Decision, progress: ReadonlyArray<Progress>): boolean {
  const row = progress.find((candidate) => candidate.paperId === decision.paperId);
  return row ? row.cycleId === decision.roundId : true;
}

export function canSend(state: EmailState, current: boolean): boolean {
  return current && (state === 'NOT_SENT' || state === 'FAILED' || state === 'BOUNCED');
}

/** "1 Accept · 1 Weak accept": what the submitted reviews recommend. */
export function recommendationCounts(reviews: ReadonlyArray<PaperReview>): string {
  const counts = new Map<string, number>();
  for (const review of reviews) {
    if (!review.submittedAt || !review.recommendation) continue;
    counts.set(review.recommendation, (counts.get(review.recommendation) ?? 0) + 1);
  }
  return [...counts.entries()]
    .map(([key, count]) => `${count} ${recommendationLabel(key)}`)
    .join(' · ');
}

export function recommendationLabel(key: string): string {
  const words = key.toLowerCase().replace(/_/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}
