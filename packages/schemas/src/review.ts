import { z } from 'zod';
import { paperSchema } from './submission.js';
import { cursorPaginationQuerySchema } from './pagination.js';

export const bidValueSchema = z.enum(['EAGER', 'YES', 'MAYBE', 'NO', 'CONFLICT']);
export const coiTypeSchema = z.enum([
  'CO_AUTHOR',
  'INSTITUTION',
  'ADVISOR_STUDENT',
  'PERSONAL',
  'FINANCIAL',
  'OTHER',
]);
export const coiSourceSchema = z.enum(['SELF', 'CHAIR', 'SYSTEM']);
export const reviewStageSchema = z.enum([
  'SUBMITTED',
  'IN_REVIEW',
  'FEEDBACK_RELEASED',
  'DECIDED',
  'REVISION_REQUESTED',
]);
export const invitationStatusSchema = z.enum(['PENDING', 'ACCEPTED', 'DECLINED', 'EXPIRED']);
export const assignmentStatusSchema = z.enum([
  'ASSIGNED',
  'ACCEPTED',
  'DECLINED',
  'COMPLETED',
  'REPLACED',
]);

export type BidValue = z.infer<typeof bidValueSchema>;
export type CoiType = z.infer<typeof coiTypeSchema>;
export type ReviewStage = z.infer<typeof reviewStageSchema>;
export type AssignmentStatus = z.infer<typeof assignmentStatusSchema>;
export type InvitationStatus = z.infer<typeof invitationStatusSchema>;

export const reviewRoundSchema = z.object({
  id: z.string().uuid(),
  organizationId: z.string().uuid(),
  conferenceId: z.string().uuid(),
  paperId: z.string().uuid(),
  submissionNumber: z.string().nullable().optional(),
  roundNumber: z.number().int().positive(),
  reviewStage: reviewStageSchema,
  reviewDueAt: z.string().datetime().nullable(),
  rebuttalDueAt: z.string().datetime().nullable(),
  revisionDueAt: z.string().datetime().nullable(),
  reviewsReleasedAt: z.string().datetime().nullable(),
  version: z.number().int(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export type ReviewRoundDto = z.infer<typeof reviewRoundSchema>;

export const reviewRoundListSchema = z.object({
  data: z.array(reviewRoundSchema),
  nextCursor: z.string().uuid().nullable(),
});

export const reviewRoundListQuerySchema = cursorPaginationQuerySchema.extend({
  paperId: z.string().uuid().optional(),
});

export const paperReviewProgressSchema = z.object({
  paperId: z.string().uuid(),
  paperTitle: z.string(),
  paperSubmittedAt: z.string().datetime().nullable().optional(),
  submissionNumber: z.string().nullable().optional(),
  paperStatus: z.string(),
  paperVersion: z.number().int(),
  cycleId: z.string().uuid().nullable(),
  roundNumber: z.number().int().positive().nullable(),
  cycleVersion: z.number().int().nullable(),
  reviewStage: reviewStageSchema,
  assignmentCount: z.number().int().nonnegative(),
  submittedReviewCount: z.number().int().nonnegative(),
  reviewsReleasedAt: z.string().datetime().nullable(),
  warning: z.string().nullable(),
});

export const paperReviewProgressListSchema = z.object({
  data: z.array(paperReviewProgressSchema),
  minimumReviews: z.number().int().positive(),
});

export type PaperReviewProgressDto = z.infer<typeof paperReviewProgressSchema>;

export const updateReviewRoundSchema = z.object({
  reviewDueAt: z.string().datetime().nullable().optional(),
  rebuttalDueAt: z.string().datetime().nullable().optional(),
  revisionDueAt: z.string().datetime().nullable().optional(),
  version: z.number().int().nonnegative(),
});

export type UpdateReviewRoundInput = z.infer<typeof updateReviewRoundSchema>;

export const reviewerInvitationSchema = z.object({
  id: z.string().uuid(),
  organizationId: z.string().uuid(),
  conferenceId: z.string().uuid(),
  email: z.string().email(),
  invitedUserId: z.string().uuid().nullable(),
  status: invitationStatusSchema,
  lifecycleStatus: z
    .enum(['PENDING', 'SENT', 'ACCEPTED', 'DECLINED', 'EXPIRED', 'REVOKED'])
    .optional(),
  version: z.number().int().optional(),
  sentAt: z.string().datetime().nullable().optional(),
  acceptedAt: z.string().datetime().nullable().optional(),
  declinedAt: z.string().datetime().nullable().optional(),
  revokedAt: z.string().datetime().nullable().optional(),
  name: z.string().nullable().optional(),
  affiliation: z.string().nullable().optional(),
  researchFields: z.array(z.string()).optional(),
  /** The roles accepting gives: REVIEWER for a reviewer invitation. */
  roles: z.array(z.string()).optional(),
  expiresAt: z.string().datetime(),
  roleNote: z.string().nullable(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export type ReviewerInvitationDto = z.infer<typeof reviewerInvitationSchema>;

export const reviewerInvitationListSchema = z.object({
  data: z.array(reviewerInvitationSchema),
  nextCursor: z.string().uuid().nullable(),
});

export const reviewerInvitationListQuerySchema = cursorPaginationQuerySchema.extend({
  includeHistory: z.enum(['true', 'false']).optional(),
  q: z.string().trim().max(200).optional(),
});

export const issueReviewerInvitationSchema = z.object({
  email: z.string().email(),
  roleNote: z.string().max(500).optional(),
  delivery: z.enum(['EMAIL', 'LINK_ONLY']).optional(),
  lifetimeDays: z.number().int().min(1).max(30).optional(),
  /** What the inviter knows about the person. Shown in the lists, and used to greet them. */
  name: z.string().trim().min(1).max(200).optional(),
  affiliation: z.string().trim().max(300).optional(),
  researchFields: z.array(z.string().trim().min(1).max(100)).max(30).optional(),
});

export type IssueReviewerInvitationInput = z.infer<typeof issueReviewerInvitationSchema>;

export const reviewerInvitationLinkSchema = z.object({
  declineUrl: z.string().url().optional(),
  invitationUrl: z.string().url(),
  email: z.string().email(),
  expiresAt: z.string().datetime(),
});

export const issuedReviewerInvitationSchema = reviewerInvitationSchema.extend({
  declineUrl: z.string().url().optional(),
  invitationUrl: z.string().url(),
});

export const invitationTokenSchema = z.object({
  token: z.string().min(32),
});

export type InvitationTokenInput = z.infer<typeof invitationTokenSchema>;

export const invitationActionResponseSchema = z.object({
  invitation: reviewerInvitationSchema,
  message: z.string(),
});

/**
 * Why an invitation cannot be used, as a code the screen turns into words.
 * Sent as `code` in the problem response.
 */
export const INVITATION_PROBLEM_CODES = [
  'INVITATION_EXPIRED',
  'INVITATION_REVOKED',
  'INVITATION_DECLINED',
  'INVITATION_OTHER_ADDRESS',
  'INVITATION_USED',
  'INVITATION_NOT_FOUND',
] as const;

export type InvitationProblemCode = (typeof INVITATION_PROBLEM_CODES)[number];

/** Accepting from an invitation link also accepts the same organisation's other pending invitations (D20). */
export const acceptInvitationFromLinkResponseSchema = z.object({
  invitation: reviewerInvitationSchema,
  conferenceName: z.string(),
  organizationName: z.string(),
  /** Other invitations from the same organisation that were accepted with it. */
  alsoAccepted: z.array(
    z.object({
      id: z.string().uuid(),
      conferenceId: z.string().uuid(),
      conferenceName: z.string(),
    }),
  ),
});

export type AcceptInvitationFromLinkResponse = z.infer<
  typeof acceptInvitationFromLinkResponseSchema
>;

/** An invitation waiting for the signed-in person's answer, for Home. */
export const myPendingInvitationSchema = z.object({
  id: z.string().uuid(),
  conferenceId: z.string().uuid(),
  conferenceName: z.string(),
  organizationName: z.string(),
  expiresAt: z.string().datetime(),
  /** The roles accepting gives: REVIEWER for a reviewer invitation. */
  roles: z.array(z.string()).optional(),
});

export const myPendingInvitationListSchema = z.object({
  data: z.array(myPendingInvitationSchema),
});

export type MyPendingInvitation = z.infer<typeof myPendingInvitationSchema>;

export const acceptPendingInvitationsResponseSchema = z.object({
  data: z.array(reviewerInvitationSchema),
  message: z.string(),
});

export type AcceptPendingInvitationsResponse = z.infer<
  typeof acceptPendingInvitationsResponseSchema
>;

export const bidSchema = z.object({
  id: z.string().uuid(),
  organizationId: z.string().uuid(),
  conferenceId: z.string().uuid(),
  paperId: z.string().uuid(),
  reviewerUserId: z.string().uuid(),
  value: bidValueSchema,
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export type BidDto = z.infer<typeof bidSchema>;

export const upsertBidSchema = z.object({
  value: bidValueSchema,
});

export type UpsertBidInput = z.infer<typeof upsertBidSchema>;

export const bidListSchema = z.object({
  data: z.array(
    bidSchema.extend({
      paperTitle: z.string().optional(),
      paperSubmittedAt: z.string().datetime().nullable().optional(),
      submissionNumber: z.string().nullable().optional(),
      reviewerName: z.string().optional(),
      reviewerEmail: z.string().email().optional(),
    }),
  ),
  nextCursor: z.string().uuid().nullable(),
});

export const blindedPaperPoolItemSchema = z.object({
  submittedAt: z.string().datetime().nullable().optional(),
  id: z.string().uuid(),
  submissionNumber: z.string().nullable().optional(),
  title: z.string(),
  abstract: z.string(),
  keywords: z.array(z.string()),
  trackId: z.string().uuid(),
  status: z.string(),
  authorships: z
    .array(
      z.object({
        id: z.string().uuid(),
        fullName: z.string(),
        email: z.string().email(),
        affiliation: z.string().nullable(),
        order: z.number().int(),
      }),
    )
    .optional(),
  myBid: bidValueSchema.nullable().optional(),
  bids: z
    .array(
      z.object({
        reviewerUserId: z.string().uuid(),
        reviewerName: z.string(),
        reviewerEmail: z.string().email(),
        value: bidValueSchema,
      }),
    )
    .optional(),
});

export type BlindedPaperPoolItemDto = z.infer<typeof blindedPaperPoolItemSchema>;

export const blindedPaperPoolSchema = z.object({
  data: z.array(blindedPaperPoolItemSchema),
  nextCursor: z.string().uuid().nullable(),
  blindingMode: z.enum(['SINGLE', 'DOUBLE', 'OPEN']),
  mode: z.enum(['reviewer', 'oversight']).optional(),
});

export const conflictOfInterestSchema = z.object({
  id: z.string().uuid(),
  organizationId: z.string().uuid(),
  conferenceId: z.string().uuid(),
  userId: z.string().uuid(),
  paperId: z.string().uuid().nullable(),
  withUserId: z.string().uuid().nullable(),
  type: coiTypeSchema,
  source: coiSourceSchema,
  note: z.string().nullable(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export type ConflictOfInterestDto = z.infer<typeof conflictOfInterestSchema>;

export const declareCoiSchema = z
  .object({
    paperId: z.string().uuid().optional(),
    withUserId: z.string().uuid().optional(),
    type: coiTypeSchema,
    note: z.string().max(1000).optional(),
    userId: z.string().uuid().optional(),
  })
  .refine((data) => data.paperId || data.withUserId, {
    message: 'Either paperId or withUserId is required',
  });

export type DeclareCoiInput = z.infer<typeof declareCoiSchema>;

export const coiListSchema = z.object({
  data: z.array(
    conflictOfInterestSchema.extend({
      userName: z.string().optional(),
      paperTitle: z.string().nullable().optional(),
      paperSubmittedAt: z.string().datetime().nullable().optional(),
      submissionNumber: z.string().nullable().optional(),
    }),
  ),
  nextCursor: z.string().uuid().nullable(),
});

export const coiListQuerySchema = cursorPaginationQuerySchema;

export const coiDeclareTargetPaperSchema = z.object({
  id: z.string().uuid(),
  title: z.string(),
  submissionNumber: z.string().nullable().optional(),
});

export const coiDeclareTargetPaperListSchema = z.object({
  data: z.array(coiDeclareTargetPaperSchema),
});

export const reviewerAssignmentSchema = z.object({
  id: z.string().uuid(),
  organizationId: z.string().uuid(),
  conferenceId: z.string().uuid(),
  roundId: z.string().uuid(),
  paperId: z.string().uuid(),
  reviewerUserId: z.string().uuid(),
  status: assignmentStatusSchema,
  releasedAt: z.string().datetime().nullable().optional(),
  /** When the reviewer said they cannot review the paper, and why. */
  declinedAt: z.string().datetime().nullable().optional(),
  declineReason: z.string().nullable().optional(),
  dueAt: z.string().datetime().nullable(),
  version: z.number().int(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export type ReviewerAssignmentDto = z.infer<typeof reviewerAssignmentSchema>;

export const createAssignmentSchema = z.object({
  roundId: z.string().uuid().optional(),
  reviewerUserId: z.string().uuid(),
  dueAt: z.string().datetime().optional(),
});

export type CreateAssignmentInput = z.infer<typeof createAssignmentSchema>;

/** The most assignments one request may create. */
export const BULK_ASSIGN_MAX = 200;

/** Many assignments at once, as the assignment workspace confirms its draft (decision D21). */
export const bulkAssignSchema = z.object({
  items: z
    .array(
      z.object({
        paperId: z.string().uuid(),
        reviewerUserId: z.string().uuid(),
        dueAt: z.string().datetime().optional(),
      }),
    )
    .min(1)
    .max(BULK_ASSIGN_MAX),
});

export type BulkAssignInput = z.infer<typeof bulkAssignSchema>;

/**
 * What happened to one row. ALREADY_ASSIGNED makes a retry safe: sending the
 * same request again assigns nothing twice and emails nobody twice.
 */
export const bulkAssignOutcomeSchema = z.enum(['ASSIGNED', 'ALREADY_ASSIGNED', 'REFUSED']);

export const bulkAssignResultSchema = z.object({
  data: z.array(
    z.object({
      paperId: z.string().uuid(),
      reviewerUserId: z.string().uuid(),
      outcome: bulkAssignOutcomeSchema,
      assignmentId: z.string().uuid().optional(),
      /** Why a row was refused, or a plain confirmation. */
      message: z.string(),
    }),
  ),
  assigned: z.number().int().nonnegative(),
  /** Reviewers who were emailed: one email each, listing their new papers. */
  reviewersEmailed: z.number().int().nonnegative(),
});

export type BulkAssignResult = z.infer<typeof bulkAssignResultSchema>;

/** Why someone cannot be given a paper. */
export const candidateBlockSchema = z.object({
  code: z.enum(['AUTHOR', 'CONFLICT', 'ON_PAPER', 'DECLINED']),
  message: z.string(),
});

/** One person who could review a paper, with what an organiser needs to choose. */
export const reviewerCandidateSchema = z.object({
  userId: z.string().uuid(),
  name: z.string(),
  email: z.string().email(),
  researchFields: z.array(z.string()),
  /** The research fields that match the paper's keywords. */
  matchedFields: z.array(z.string()),
  /** Papers they hold in open review cycles, and how many of those are not in yet or late. */
  assigned: z.number().int().nonnegative(),
  outstanding: z.number().int().nonnegative(),
  overdue: z.number().int().nonnegative(),
  /** True when they were on this paper before and were taken off; they can be put back. */
  wasReleased: z.boolean(),
  blocked: candidateBlockSchema.nullable(),
});

export type ReviewerCandidate = z.infer<typeof reviewerCandidateSchema>;

export const reviewerCandidatesSchema = z.object({
  paperId: z.string().uuid(),
  keywords: z.array(z.string()),
  minimumReviews: z.number().int().positive(),
  /** Unblocked people first, best field match first, then the lightest load. */
  data: z.array(reviewerCandidateSchema),
});

export type ReviewerCandidates = z.infer<typeof reviewerCandidatesSchema>;

export const assignmentListSchema = z.object({
  data: z.array(
    reviewerAssignmentSchema.extend({
      paperTitle: z.string().optional(),
      paperSubmittedAt: z.string().datetime().nullable().optional(),
      submissionNumber: z.string().nullable().optional(),
      reviewerName: z.string().optional(),
      reviewerEmail: z.string().email().optional(),
      bidValue: bidValueSchema.nullable().optional(),
      reviewProgress: z.enum(['NOT_STARTED', 'DRAFT', 'SUBMITTED']).optional(),
    }),
  ),
  nextCursor: z.string().uuid().nullable(),
});

export const assignmentListQuerySchema = cursorPaginationQuerySchema;

export const assignmentActionResponseSchema = z.object({
  assignment: reviewerAssignmentSchema,
  message: z.string(),
});

export const copyAssignmentsFromPreviousRoundSchema = z.object({
  paperIds: z.array(z.string().uuid()).optional(),
});

export const copyAssignmentFailureSchema = z.object({
  paperId: z.string().uuid(),
  reviewerUserId: z.string().uuid(),
  reason: z.string(),
});

export const copyAssignmentsFromPreviousRoundResponseSchema = z.object({
  createdCount: z.number().int().nonnegative(),
  skippedCount: z.number().int().nonnegative(),
  failures: z.array(copyAssignmentFailureSchema),
  previousRoundNumber: z.number().int().positive(),
  message: z.string(),
});

export type CopyAssignmentsFromPreviousRoundInput = z.infer<
  typeof copyAssignmentsFromPreviousRoundSchema
>;
export type CopyAssignmentsFromPreviousRoundResponse = z.infer<
  typeof copyAssignmentsFromPreviousRoundResponseSchema
>;

/** Re-export for organizer paper detail with assignment context */
export const paperWithAssignmentsSchema = paperSchema.extend({
  assignments: z.array(reviewerAssignmentSchema).optional(),
});

export const recommendationSchema = z.enum([
  'STRONG_ACCEPT',
  'ACCEPT',
  'WEAK_ACCEPT',
  'BORDERLINE',
  'WEAK_REJECT',
  'REJECT',
  'STRONG_REJECT',
]);

export type Recommendation = z.infer<typeof recommendationSchema>;

/**
 * How long a reviewer had before each assignment stored its own deadline.
 * It is only the fallback for those older assignments now; a new assignment
 * takes its window from the conference setting `review.assignmentWindowDays`.
 */
export const LEGACY_REVIEW_WINDOW_DAYS = 7;

/** The deadline for a new assignment: the window, or the review deadline if that comes first. */
export function reviewerAssignmentDueAt(
  assignedAt: Date,
  finalReviewDueAt: Date | null | undefined,
  windowDays: number = LEGACY_REVIEW_WINDOW_DAYS,
): Date {
  const windowEnd = new Date(assignedAt.getTime() + windowDays * 24 * 60 * 60 * 1000);
  if (finalReviewDueAt && finalReviewDueAt.getTime() < windowEnd.getTime()) {
    return finalReviewDueAt;
  }
  return windowEnd;
}

export const reviewVisibilitySchema = z.enum(['HIDDEN', 'AUTHOR_VISIBLE', 'PUBLIC']);

export type ReviewVisibility = z.infer<typeof reviewVisibilitySchema>;

export const reviewSchema = z.object({
  id: z.string().uuid(),
  organizationId: z.string().uuid(),
  conferenceId: z.string().uuid(),
  assignmentId: z.string().uuid(),
  roundId: z.string().uuid(),
  roundNumber: z.number().int().positive().optional(),
  paperId: z.string().uuid(),
  reviewerUserId: z.string().uuid().optional(),
  /** Committee-only identity fields; omitted from author-facing reviews. */
  reviewerName: z.string().optional(),
  reviewerEmail: z.string().email().optional(),
  /** Present on assignment review payloads so reviewers can download the assigned PDF. */
  paperTitle: z.string().optional(),
  /** What the paper is about, for its reviewer. Authors are never included. */
  paperAbstract: z.string().optional(),
  paperKeywords: z.array(z.string()).optional(),
  paperSubmittedAt: z.string().datetime().nullable().optional(),
  submissionNumber: z.string().nullable().optional(),
  currentVersionId: z.string().uuid().nullable().optional(),
  canEdit: z.boolean().optional(),
  editLockReason: z.string().nullable().optional(),
  scores: z.record(z.string(), z.number()),
  recommendation: recommendationSchema.nullable(),
  confidence: z.number().int().min(1).max(5).nullable(),
  commentsToAuthors: z.string().nullable(),
  commentsToChairs: z.string().nullable().optional(),
  /** The version of the review form this review was written against. */
  formVersion: z.number().int().positive().optional(),
  visibility: reviewVisibilitySchema,
  submittedAt: z.string().datetime().nullable(),
  hasPendingEdit: z.boolean().optional(),
  revisionResponse: z.string().nullable().optional(),
  version: z.number().int(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export type ReviewDto = z.infer<typeof reviewSchema>;

export const saveReviewSchema = z.object({
  scores: z.record(z.string(), z.number()).default({}),
  recommendation: recommendationSchema.nullable().optional(),
  confidence: z.number().int().min(1).max(5).nullable().optional(),
  commentsToAuthors: z.string().max(20000).nullable().optional(),
  commentsToChairs: z.string().max(20000).nullable().optional(),
  version: z.number().int().nonnegative(),
});

export type SaveReviewInput = z.infer<typeof saveReviewSchema>;

export const submitReviewSchema = z.object({
  version: z.number().int().nonnegative(),
});

export type SubmitReviewInput = z.infer<typeof submitReviewSchema>;

export const reviewActionResponseSchema = z.object({
  review: reviewSchema,
  message: z.string(),
});

export const reviewListSchema = z.object({
  data: z.array(reviewSchema),
  roundId: z.string().uuid().optional(),
  reviewStage: reviewStageSchema.optional(),
  nextCursor: z.string().uuid().nullable(),
});

export const reviewListQuerySchema = cursorPaginationQuerySchema.extend({
  roundId: z.string().uuid().optional(),
});

export type ReviewListDto = z.infer<typeof reviewListSchema>;

/** A reviewer saying they cannot review an assigned paper. */
export const declineAssignmentSchema = z.object({
  reason: z.string().trim().min(1, 'Say why you cannot review this paper').max(1000),
});

export type DeclineAssignmentInput = z.infer<typeof declineAssignmentSchema>;

export const declineAssignmentResponseSchema = z.object({
  assignment: reviewerAssignmentSchema,
  message: z.string(),
});

export const myAssignmentItemSchema = reviewerAssignmentSchema.extend({
  paperTitle: z.string(),
  /** What the paper is about. Authors are never part of an assignment. */
  paperAbstract: z.string().optional(),
  paperKeywords: z.array(z.string()).optional(),
  paperSubmittedAt: z.string().datetime().nullable().optional(),
  submissionNumber: z.string().nullable().optional(),
  currentVersionId: z.string().uuid().nullable().optional(),
  roundNumber: z.number().int(),
  reviewStage: reviewStageSchema,
  review: reviewSchema.nullable().optional(),
});

export type MyAssignmentItemDto = z.infer<typeof myAssignmentItemSchema>;

export const myAssignmentsSchema = z.object({
  data: z.array(myAssignmentItemSchema),
  nextCursor: z.string().uuid().nullable(),
});

export const myAssignmentsQuerySchema = cursorPaginationQuerySchema;

export const releaseReviewsSchema = z.object({
  version: z.number().int().nonnegative(),
  rebuttalDueAt: z.string().datetime().optional(),
  /**
   * Release only these submitted reviews. Omit to release every hidden submitted
   * review in the cycle. Every listed review must be submitted and still hidden.
   */
  reviewIds: z
    .array(z.string().uuid())
    .min(1)
    .max(100)
    .refine((ids) => new Set(ids).size === ids.length, 'Review ids must be unique')
    .optional(),
});

export type ReleaseReviewsInput = z.infer<typeof releaseReviewsSchema>;

export const releaseReviewsResponseSchema = z.object({
  releasedCount: z.number().int(),
  round: reviewRoundSchema,
  message: z.string(),
});

export const rebuttalSchema = z.object({
  id: z.string().uuid(),
  organizationId: z.string().uuid(),
  conferenceId: z.string().uuid(),
  paperId: z.string().uuid(),
  roundId: z.string().uuid(),
  authoredByUserId: z.string().uuid(),
  body: z.string(),
  submittedAt: z.string().datetime().nullable(),
  version: z.number().int(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export type RebuttalDto = z.infer<typeof rebuttalSchema>;

export const submitRebuttalSchema = z.object({
  body: z.string().min(1).max(50000),
  version: z.number().int().nonnegative().optional(),
});

export type SubmitRebuttalInput = z.infer<typeof submitRebuttalSchema>;

export const rebuttalActionResponseSchema = z.object({
  rebuttal: rebuttalSchema,
  message: z.string(),
});

export const rebuttalQuerySchema = z.object({
  roundId: z.string().uuid().optional(),
});

export const decisionOutcomeSchema = z.enum([
  'ACCEPT',
  'REJECT',
  'MINOR_REVISION',
  'MAJOR_REVISION',
]);

export type DecisionOutcome = z.infer<typeof decisionOutcomeSchema>;

export const decisionSchema = z.object({
  id: z.string().uuid(),
  organizationId: z.string().uuid(),
  conferenceId: z.string().uuid(),
  paperId: z.string().uuid(),
  roundId: z.string().uuid(),
  decidedById: z.string().uuid(),
  outcome: decisionOutcomeSchema,
  rationale: z.string().nullable(),
  notifiedAt: z.string().datetime().nullable(),
  version: z.number().int(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export type DecisionDto = z.infer<typeof decisionSchema>;

export const decisionListSchema = z.object({
  data: z.array(
    decisionSchema.extend({
      paperTitle: z.string().optional(),
      paperSubmittedAt: z.string().datetime().nullable().optional(),
      submissionNumber: z.string().nullable().optional(),
      roundNumber: z.number().int().optional(),
    }),
  ),
  roundId: z.string().uuid().optional(),
  nextCursor: z.string().uuid().nullable(),
});

export const decisionQuerySchema = cursorPaginationQuerySchema.extend({
  roundId: z.string().uuid().optional(),
  outcome: decisionOutcomeSchema.optional(),
});

export type DecisionListDto = z.infer<typeof decisionListSchema>;

export const makeDecisionSchema = z.object({
  roundId: z.string().uuid().optional(),
  outcome: decisionOutcomeSchema,
  rationale: z.string().max(10000).nullable().optional(),
  version: z.number().int().nonnegative(),
  notify: z.boolean().optional(),
});

export type MakeDecisionInput = z.infer<typeof makeDecisionSchema>;

export const updateDecisionRationaleSchema = z.object({
  rationale: z.string().max(10000).nullable(),
  version: z.number().int().nonnegative(),
});

export type UpdateDecisionRationaleInput = z.infer<typeof updateDecisionRationaleSchema>;

export const bulkDecisionItemSchema = z.object({
  paperId: z.string().uuid(),
  outcome: decisionOutcomeSchema,
  rationale: z.string().max(10000).nullable().optional(),
});

export const bulkDecisionSchema = z.object({
  items: z.array(bulkDecisionItemSchema).min(1).max(100),
  notify: z.boolean().optional(),
});

export type BulkDecisionInput = z.infer<typeof bulkDecisionSchema>;

export const notifyDecisionsSchema = z.object({
  paperIds: z.array(z.string().uuid()).optional(),
});

export type NotifyDecisionsInput = z.infer<typeof notifyDecisionsSchema>;

export const decisionActionResponseSchema = z.object({
  decision: decisionSchema,
  message: z.string(),
  warnings: z.array(z.string()),
  nextRound: reviewRoundSchema.nullable().optional(),
});

export type DecisionActionResponse = z.infer<typeof decisionActionResponseSchema>;

export const bulkDecisionResponseSchema = z.object({
  data: z.array(decisionSchema),
  failures: z.array(
    z.object({
      paperId: z.string().uuid(),
      reason: z.string(),
    }),
  ),
  message: z.string(),
});

export type BulkDecisionResponse = z.infer<typeof bulkDecisionResponseSchema>;

export const notifyDecisionsResponseSchema = z.object({
  notifiedCount: z.number().int(),
  message: z.string(),
});

export type NotifyDecisionsResponse = z.infer<typeof notifyDecisionsResponseSchema>;

/** Chair coordination exposes assignment metadata, never private draft text. */
export const coordinationAssignmentSchema = reviewerAssignmentSchema.extend({
  reviewerName: z.string(),
  reviewerEmail: z.string().email(),
  reviewProgress: z.enum(['NOT_STARTED', 'DRAFT', 'SUBMITTED']),
  overdue: z.boolean(),
});
export const reviewLedgerPaperSchema = paperReviewProgressSchema.extend({
  isCurrentCycle: z.boolean(),
  trackId: z.string().uuid(),
  trackName: z.string(),
  reviewDueAt: z.string().datetime().nullable(),
  assignments: z.array(coordinationAssignmentSchema),
  needsReviewers: z.boolean(),
  overdueReviewCount: z.number().int().nonnegative(),
  readyForDecision: z.boolean(),
  canIntervene: z.boolean(),
  canReleaseReviews: z.boolean(),
  /** What the paper is about, for matching reviewers. */
  paperKeywords: z.array(z.string()).optional(),
  /** Reviewers who said they cannot review it in this cycle. */
  declinedCount: z.number().int().nonnegative().optional(),
});

/** The queues of the reviewer assignment workspace, by paper. */
export const coordinationQueueSchema = z.enum([
  'ALL',
  'NEEDS_REVIEWERS',
  'OVERDUE',
  'DECLINED',
  'READY_TO_DECIDE',
]);

/**
 * Narrows the list. With no query the whole conference comes back, as before.
 * The summary always counts the whole conference, whatever the filter.
 */
export const coordinationQuerySchema = z.object({
  queue: coordinationQueueSchema.optional(),
  /** Part of a title or a paper number. */
  q: z.string().trim().max(200).optional(),
  trackId: z.string().uuid().optional(),
  /** Only this paper's rows, for the paper page. */
  paperId: z.string().uuid().optional(),
  /** Leave earlier review cycles out. */
  currentOnly: z.enum(['true', 'false']).optional(),
  limit: z.coerce.number().int().min(1).max(200).optional(),
  offset: z.coerce.number().int().min(0).optional(),
});

export type CoordinationQuery = z.infer<typeof coordinationQuerySchema>;

export const reviewCoordinationSchema = z.object({
  observedAt: z.string().datetime(),
  minimumReviews: z.number().int().positive(),
  data: z.array(reviewLedgerPaperSchema),
  summary: z.object({
    needsReviewers: z.number().int().nonnegative(),
    overdueReviews: z.number().int().nonnegative(),
    overduePapers: z.number().int().nonnegative(),
    readyForDecision: z.number().int().nonnegative(),
    pendingInvitations: z.number().int().nonnegative().nullable(),
    /** Papers with a reviewer who declined in the current cycle. */
    declinedPapers: z.number().int().nonnegative().optional(),
  }),
  /** How many rows match the filter, and where the next page starts. Sent when a page was asked for. */
  total: z.number().int().nonnegative().optional(),
  nextOffset: z.number().int().nonnegative().nullable().optional(),
  deadlines: z.object({
    reviewDueAt: z.string().datetime().nullable(),
    rebuttalDueAt: z.string().datetime().nullable(),
  }),
});
export type ReviewCoordinationDto = z.infer<typeof reviewCoordinationSchema>;
/**
 * The counts and deadlines of the coordination ledger without its rows. The
 * overview shows only these; the ledger itself is several hundred kilobytes.
 */
export const reviewCoordinationSummarySchema = reviewCoordinationSchema.pick({
  observedAt: true,
  summary: true,
  deadlines: true,
});
export type ReviewCoordinationSummaryDto = z.infer<typeof reviewCoordinationSummarySchema>;

/**
 * The one meaning of "overdue" for a review: past its date, not sent, and its
 * cycle still open (paper in review, reviews not shared, no decision). It is
 * counted in reviews; the number of papers is shown beside it.
 */
export function isReviewOverdue(
  review: { active: boolean; submitted: boolean; cycleOpen: boolean; dueAt: Date },
  now: Date,
): boolean {
  return review.active && !review.submitted && review.cycleOpen && review.dueAt < now;
}

/** One thing that happened to a paper's reviewers, for the paper's history. */
export const assignmentHistoryItemSchema = z.object({
  id: z.string().uuid(),
  at: z.string().datetime(),
  /** Who did it; null when the person no longer exists. */
  actorName: z.string().nullable(),
  action: z.enum([
    'ASSIGNED',
    'PUT_BACK',
    'RELEASED',
    'REPLACED',
    'EXTENDED',
    'REMINDED',
    'DECLINED',
  ]),
  reviewerName: z.string().nullable(),
  /** The reason given, or the new date. */
  detail: z.string().nullable(),
});

export const assignmentHistorySchema = z.object({
  data: z.array(assignmentHistoryItemSchema),
});

export type AssignmentHistoryItem = z.infer<typeof assignmentHistoryItemSchema>;
export type ReviewLedgerPaperDto = z.infer<typeof reviewLedgerPaperSchema>;
export type CoordinationAssignmentDto = z.infer<typeof coordinationAssignmentSchema>;

export const assignmentInterventionSchema = z
  .object({
    action: z.enum(['REMIND', 'EXTEND', 'REPLACE', 'RELEASE']),
    version: z.number().int().nonnegative(),
    reason: z.string().trim().min(1).max(1000).optional(),
    dueAt: z.string().datetime().optional(),
    reviewerUserId: z.string().uuid().optional(),
  })
  .superRefine((input, ctx) => {
    if (input.action !== 'REMIND' && !input.reason) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['reason'],
        message: 'A reason is required',
      });
    }
    if (input.action === 'EXTEND' && !input.dueAt) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['dueAt'],
        message: 'A deadline is required',
      });
    }
    if (input.action === 'REPLACE' && !input.reviewerUserId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['reviewerUserId'],
        message: 'Choose a replacement reviewer',
      });
    }
  });
export type AssignmentInterventionInput = z.infer<typeof assignmentInterventionSchema>;
export const assignmentInterventionResponseSchema = z.object({
  message: z.string(),
  assignmentId: z.string().uuid(),
  notificationWarning: z.string().optional(),
});

/** Persisted assignment overrides are authoritative, including chair extensions. */
export function effectiveReviewDeadline(
  assignment: { createdAt: Date; dueAt?: Date | null },
  cycleDueAt: Date | null | undefined,
  conferenceDueAt: Date | null | undefined,
): Date {
  return (
    assignment.dueAt ?? reviewerAssignmentDueAt(assignment.createdAt, cycleDueAt ?? conferenceDueAt)
  );
}
