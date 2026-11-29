import type { DecisionOutcome } from '@openconferences/db';
import type { ReviewStage } from '@openconferences/schemas';
import { conferenceSettingsOf } from '../tenancy/conference-settings';

const REVISION_OUTCOMES = new Set<DecisionOutcome>(['MINOR_REVISION', 'MAJOR_REVISION']);

export function deriveReviewStage(input: {
  reviewsReleasedAt: Date | null;
  decisionOutcome: DecisionOutcome | null;
  hasNewerCycle: boolean;
}): ReviewStage {
  if (input.hasNewerCycle) return 'IN_REVIEW';
  if (input.decisionOutcome === 'ACCEPT' || input.decisionOutcome === 'REJECT') return 'DECIDED';
  if (input.decisionOutcome && REVISION_OUTCOMES.has(input.decisionOutcome)) {
    return 'REVISION_REQUESTED';
  }
  if (input.reviewsReleasedAt) return 'FEEDBACK_RELEASED';
  return 'IN_REVIEW';
}

/** Reviews a paper needs before a decision, from the conference's settings. */
export function minimumReviewsFor(conference: {
  settings: unknown;
  reviewConfig?: unknown;
}): number {
  return conferenceSettingsOf(conference)['review.minimumReviews'];
}

export function reviewCountWarning(submitted: number, minimum: number): string | null {
  if (submitted >= minimum) return null;
  return `${submitted} of ${minimum} required reviews submitted`;
}
