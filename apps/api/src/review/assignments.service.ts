import { ReviewCoordinationService } from './coordination.service';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { RoleKind, BidValue, ReviewRound } from '@openconferences/db';
import {
  generateId,
  loadConferenceRuntime,
  withTenantContext,
  phaseClosesAt,
} from '@openconferences/db';
import type {
  BulkAssignInput,
  BulkAssignResult,
  CopyAssignmentsFromPreviousRoundInput,
  CreateAssignmentInput,
  ReviewerAssignmentDto,
  ReviewerCandidates,
} from '@openconferences/schemas';
import {
  effectiveReviewDeadline,
  isModuleOn,
  reviewerAssignmentDueAt,
} from '@openconferences/schemas';
import {
  paginateItems,
  prismaCursorArgs,
  resolveLimit,
  type CursorPaginationOptions,
} from '../common/pagination/cursor';
import { AuditService } from '../audit/audit.service';
import { NotificationPublisher } from '../messaging/notification.publisher';
import { ConferenceService } from '../tenancy/conference.service';
import { canCoordinateReview } from '../tenancy/role-hierarchy';
import { CoiCheckService } from './coi-check.service';
import { RoundsService } from './rounds.service';
import { mapReviewerAssignment } from './review.mapper';
import { minimumReviewsFor } from './review-stage';

type CreatedAssignment = {
  assignment: ReturnType<typeof mapReviewerAssignment>;
  reviewerEmail: string;
  paperTitle: string;
};

@Injectable()
export class AssignmentsService {
  constructor(
    private readonly conferences: ConferenceService,
    private readonly rounds: RoundsService,
    private readonly coiCheck: CoiCheckService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationPublisher,
    private readonly coordination: ReviewCoordinationService,
  ) {}

  async list(
    userId: string,
    conferenceId: string,
    roundId: string,
    roles: RoleKind[],
    options: CursorPaginationOptions = {},
  ): Promise<{
    data: Array<
      ReviewerAssignmentDto & {
        paperTitle?: string;
        reviewerName?: string;
        reviewerEmail?: string;
        bidValue?: BidValue | null;
        reviewProgress?: 'NOT_STARTED' | 'DRAFT' | 'SUBMITTED';
      }
    >;
    nextCursor: string | null;
  }> {
    if (!canCoordinateReview(roles)) {
      throw new ForbiddenException('Insufficient permissions to list assignments');
    }

    const conference = await this.conferences.loadConference(userId, conferenceId, roles);
    const round = await this.rounds.loadRound(userId, conferenceId, roundId, roles);
    const limit = resolveLimit(options.limit);

    const rows = await withTenantContext(
      { userId, conferenceId, organizationId: conference.organizationId },
      async (tx) =>
        tx.reviewerAssignment.findMany({
          where: { roundId, conferenceId, status: { notIn: ['DECLINED', 'REPLACED'] } },
          include: {
            paper: { select: { title: true, submissionNumber: true, submittedAt: true } },
            reviewer: { select: { name: true, email: true } },
            review: { select: { submittedAt: true } },
          },
          orderBy: { createdAt: 'desc' },
          ...prismaCursorArgs(options, limit),
        }),
    );

    const page = paginateItems(rows, limit, (row) => row.id);

    const bids = await withTenantContext(
      { userId, conferenceId, organizationId: conference.organizationId },
      async (tx) =>
        tx.bid.findMany({
          where: {
            conferenceId,
            paperId: { in: page.data.map((a) => a.paperId) },
            reviewerUserId: { in: page.data.map((a) => a.reviewerUserId) },
          },
        }),
    );

    const bidMap = new Map(bids.map((b) => [`${b.paperId}:${b.reviewerUserId}`, b.value]));

    return {
      data: page.data.map((a) => ({
        ...mapReviewerAssignment(a),
        dueAt: effectiveReviewDeadline(
          a,
          round.reviewDueAt,
          phaseClosesAt(conference, 'REVIEW'),
        ).toISOString(),
        reviewProgress: a.review?.submittedAt
          ? ('SUBMITTED' as const)
          : a.review
            ? ('DRAFT' as const)
            : ('NOT_STARTED' as const),
        paperTitle: a.paper.title,
        paperSubmittedAt: a.paper.submittedAt?.toISOString() ?? null,
        submissionNumber: a.paper.submissionNumber,
        reviewerName: a.reviewer.name,
        reviewerEmail: a.reviewer.email,
        bidValue: bidMap.get(`${a.paperId}:${a.reviewerUserId}`) ?? null,
      })),
      nextCursor: page.nextCursor,
    };
  }

  async copyFromPreviousRound(
    userId: string,
    conferenceId: string,
    roundId: string,
    input: CopyAssignmentsFromPreviousRoundInput,
    roles: RoleKind[],
  ) {
    if (!canCoordinateReview(roles)) {
      throw new ForbiddenException('Insufficient permissions to assign reviewers');
    }

    const conference = await this.conferences.loadConference(userId, conferenceId, roles);
    const targetRound = await this.rounds.loadRound(userId, conferenceId, roundId, roles);

    const decided = await withTenantContext({ userId, conferenceId }, async (tx) =>
      tx.decision.findFirst({ where: { roundId: targetRound.id, conferenceId } }),
    );
    if (decided) {
      throw new ConflictException('Cannot assign reviewers after this cycle has a decision');
    }

    if (targetRound.roundNumber <= 1) {
      throw new BadRequestException('There is no previous cycle to copy assignments from');
    }

    const previousRound = await withTenantContext({ userId, conferenceId }, async (tx) =>
      tx.reviewRound.findFirst({
        where: {
          conferenceId,
          paperId: targetRound.paperId,
          roundNumber: targetRound.roundNumber - 1,
        },
      }),
    );

    if (!previousRound) {
      throw new NotFoundException('Previous review round not found');
    }

    const paperIdFilter = input.paperIds?.length ? new Set(input.paperIds) : null;

    const sourceAssignments = await withTenantContext(
      { userId, conferenceId, organizationId: conference.organizationId },
      async (tx) =>
        tx.reviewerAssignment.findMany({
          where: {
            conferenceId,
            roundId: previousRound.id,
            ...(paperIdFilter ? { paperId: { in: [...paperIdFilter] } } : {}),
          },
          include: {
            paper: { select: { id: true, title: true, status: true } },
          },
          orderBy: { createdAt: 'asc' },
        }),
    );

    let createdCount = 0;
    let skippedCount = 0;
    const failures: Array<{ paperId: string; reviewerUserId: string; reason: string }> = [];

    for (const source of sourceAssignments) {
      const outcome = await this.tryCreateAssignment(
        userId,
        conference.organizationId,
        conferenceId,
        targetRound,
        source.paperId,
        source.reviewerUserId,
        targetRound.reviewDueAt ?? phaseClosesAt(conference, 'REVIEW'),
      );

      if (outcome.kind === 'created') {
        createdCount += 1;
        await this.audit.log({
          actorUserId: userId,
          organizationId: conference.organizationId,
          conferenceId,
          action: 'reviewer.assigned',
          entity: 'ReviewerAssignment',
          entityId: outcome.assignment.id,
          diff: {
            paperId: source.paperId,
            reviewerUserId: source.reviewerUserId,
            roundId,
            copiedFromRoundId: previousRound.id,
          },
        });
        await this.notifications.publishReviewerAssigned({
          to: outcome.reviewerEmail,
          reviewerName: outcome.reviewerName,
          conferenceName: conference.name,
          conferenceId,
          organizationId: conference.organizationId,
          paperTitle: outcome.paperTitle,
          roundNumber: targetRound.roundNumber,
          dueAt: outcome.assignment.dueAt ?? 'TBD',
          assignmentId: outcome.assignment.id,
          idempotencyKey: `reviewer-assignment-${outcome.assignment.id}`,
        });
        continue;
      }

      if (outcome.kind === 'skipped') {
        skippedCount += 1;
        continue;
      }

      failures.push({
        paperId: source.paperId,
        reviewerUserId: source.reviewerUserId,
        reason: outcome.reason,
      });
    }

    await this.audit.log({
      actorUserId: userId,
      organizationId: conference.organizationId,
      conferenceId,
      action: 'reviewer.assignments_copied_from_previous_round',
      entity: 'ReviewRound',
      entityId: roundId,
      diff: {
        previousRoundId: previousRound.id,
        previousRoundNumber: previousRound.roundNumber,
        createdCount,
        skippedCount,
        failureCount: failures.length,
      },
    });

    return {
      createdCount,
      skippedCount,
      failures,
      previousRoundNumber: previousRound.roundNumber,
      message:
        createdCount > 0
          ? `Copied ${createdCount} assignment${createdCount === 1 ? '' : 's'} from Round ${previousRound.roundNumber}.`
          : `No assignments were copied from Round ${previousRound.roundNumber}.`,
    };
  }

  async assign(
    userId: string,
    conferenceId: string,
    paperId: string,
    input: CreateAssignmentInput,
    roles: RoleKind[],
  ) {
    if (!canCoordinateReview(roles)) {
      throw new ForbiddenException('Insufficient permissions to assign reviewers');
    }

    const explicitDueAt = input.dueAt ? new Date(input.dueAt) : undefined;
    if (
      explicitDueAt &&
      (!Number.isFinite(explicitDueAt.getTime()) || explicitDueAt <= new Date())
    ) {
      throw new BadRequestException('Choose a future individual review deadline');
    }
    const conference = await this.conferences.loadConference(userId, conferenceId, roles);
    const round = input.roundId
      ? await this.rounds.loadRound(userId, conferenceId, input.roundId, roles)
      : await withTenantContext(
          { userId, conferenceId, organizationId: conference.organizationId },
          async (tx) =>
            this.rounds.ensureOpenCycle(tx, {
              organizationId: conference.organizationId,
              conferenceId,
              paperId,
              reviewDueAt: phaseClosesAt(conference, 'REVIEW'),
              rebuttalDueAt: phaseClosesAt(conference, 'AUTHOR_RESPONSE'),
            }),
        );

    if (round.paperId !== paperId) {
      throw new ConflictException('Review cycle does not belong to this paper');
    }

    const decided = await withTenantContext({ userId, conferenceId }, async (tx) =>
      tx.decision.findFirst({ where: { roundId: round.id, conferenceId } }),
    );
    if (decided) {
      throw new ConflictException('Cannot assign reviewers after this cycle has a decision');
    }

    const outcome = await this.tryCreateAssignment(
      userId,
      conference.organizationId,
      conferenceId,
      round,
      paperId,
      input.reviewerUserId,
      round.reviewDueAt ?? phaseClosesAt(conference, 'REVIEW'),
      explicitDueAt,
    );

    if (outcome.kind === 'skipped') {
      throw new ConflictException(outcome.reason);
    }

    if (outcome.kind === 'failed') {
      if (outcome.reason === 'Paper not found') {
        throw new NotFoundException(outcome.reason);
      }
      if (outcome.reason === 'Reviewer not found in this conference') {
        throw new NotFoundException(outcome.reason);
      }
      throw new ConflictException(outcome.reason);
    }

    await this.audit.log({
      actorUserId: userId,
      organizationId: conference.organizationId,
      conferenceId,
      action: 'reviewer.assigned',
      entity: 'ReviewerAssignment',
      entityId: outcome.assignment.id,
      diff: {
        paperId,
        reviewerUserId: input.reviewerUserId,
        roundId: round.id,
        dueAt: outcome.assignment.dueAt,
      },
    });

    await this.notifications.publishReviewerAssigned({
      to: outcome.reviewerEmail,
      reviewerName: outcome.reviewerName,
      conferenceName: conference.name,
      conferenceId,
      organizationId: conference.organizationId,
      paperTitle: outcome.paperTitle,
      roundNumber: round.roundNumber,
      dueAt: outcome.assignment.dueAt ?? 'TBD',
      assignmentId: outcome.assignment.id,
      idempotencyKey: `reviewer-assignment-${outcome.assignment.id}`,
    });

    return {
      assignment: outcome.assignment,
      message: 'Reviewer assigned successfully',
    };
  }

  async unassign(userId: string, conferenceId: string, assignmentId: string, roles: RoleKind[]) {
    if (!canCoordinateReview(roles))
      throw new ForbiddenException('Insufficient permissions to remove assignments');
    const conference = await this.conferences.loadConference(userId, conferenceId, roles);
    const row = await withTenantContext(
      { userId, conferenceId, organizationId: conference.organizationId },
      (tx) => tx.reviewerAssignment.findFirst({ where: { id: assignmentId, conferenceId } }),
    );
    if (!row) throw new NotFoundException('Assignment not found');
    if (row.releasedAt) return;
    await this.coordination.intervene(
      userId,
      conferenceId,
      assignmentId,
      {
        action: 'RELEASE',
        version: row.version,
        reason: 'Released through the organizer assignment removal action',
      },
      roles,
    );
  }

  /**
   * Assigns many reviewers in one request, as the assignment workspace
   * confirms its draft (decision D21). Every row goes through the same checks
   * as a single assignment and gets its own result. Each reviewer receives one
   * email listing their new papers. Sending the same request again is safe:
   * rows that already exist come back as ALREADY_ASSIGNED and nobody is
   * emailed twice.
   */
  async assignMany(
    userId: string,
    conferenceId: string,
    input: BulkAssignInput,
    roles: RoleKind[],
  ): Promise<BulkAssignResult> {
    if (!canCoordinateReview(roles)) {
      throw new ForbiddenException('Insufficient permissions to assign reviewers');
    }
    const conference = await this.conferences.loadConference(userId, conferenceId, roles);
    const tenant = { userId, conferenceId, organizationId: conference.organizationId };
    const data: BulkAssignResult['data'] = [];
    const created: Array<{
      reviewerUserId: string;
      reviewerEmail: string;
      reviewerName: string;
      paperTitle: string;
      submissionNumber: string | null;
      roundNumber: number;
      assignmentId: string;
      dueAt: string | null;
    }> = [];
    const seen = new Set<string>();

    for (const item of input.items) {
      const row = { paperId: item.paperId, reviewerUserId: item.reviewerUserId };
      const refuse = (message: string) => data.push({ ...row, outcome: 'REFUSED', message });
      const pair = `${item.paperId}:${item.reviewerUserId}`;
      if (seen.has(pair)) {
        refuse('This reviewer is listed twice for the paper');
        continue;
      }
      seen.add(pair);
      const explicitDueAt = item.dueAt ? new Date(item.dueAt) : undefined;
      if (explicitDueAt && explicitDueAt <= new Date()) {
        refuse('Choose a future individual review deadline');
        continue;
      }
      try {
        const round = await withTenantContext(tenant, async (tx) => {
          const paper = await tx.paper.findFirst({
            where: { id: item.paperId, conferenceId },
            select: { id: true },
          });
          if (!paper) throw new NotFoundException('Paper not found');
          const cycle = await this.rounds.ensureOpenCycle(tx, {
            organizationId: conference.organizationId,
            conferenceId,
            paperId: item.paperId,
            reviewDueAt: phaseClosesAt(conference, 'REVIEW'),
            rebuttalDueAt: phaseClosesAt(conference, 'AUTHOR_RESPONSE'),
          });
          const decided = await tx.decision.findFirst({
            where: { roundId: cycle.id, conferenceId },
            select: { id: true },
          });
          if (decided)
            throw new ConflictException('Cannot assign reviewers after this cycle has a decision');
          return cycle;
        });

        const outcome = await this.tryCreateAssignment(
          userId,
          conference.organizationId,
          conferenceId,
          round,
          item.paperId,
          item.reviewerUserId,
          round.reviewDueAt ?? phaseClosesAt(conference, 'REVIEW'),
          explicitDueAt,
        );
        if (outcome.kind === 'skipped' && outcome.assignmentId) {
          data.push({
            ...row,
            outcome: 'ALREADY_ASSIGNED',
            assignmentId: outcome.assignmentId,
            message: 'Already assigned',
          });
          continue;
        }
        if (outcome.kind !== 'created') {
          refuse(outcome.reason);
          continue;
        }
        await this.audit.log({
          actorUserId: userId,
          organizationId: conference.organizationId,
          conferenceId,
          action: outcome.putBack ? 'reviewer.put_back' : 'reviewer.assigned',
          entity: 'ReviewerAssignment',
          entityId: outcome.assignment.id,
          diff: {
            paperId: item.paperId,
            reviewerUserId: item.reviewerUserId,
            roundId: round.id,
            dueAt: outcome.assignment.dueAt,
          },
        });
        data.push({
          ...row,
          outcome: 'ASSIGNED',
          assignmentId: outcome.assignment.id,
          message: outcome.putBack ? 'Put back on the paper' : 'Assigned',
        });
        created.push({
          reviewerUserId: item.reviewerUserId,
          reviewerEmail: outcome.reviewerEmail,
          reviewerName: outcome.reviewerName,
          paperTitle: outcome.paperTitle,
          submissionNumber: outcome.submissionNumber,
          roundNumber: round.roundNumber,
          assignmentId: outcome.assignment.id,
          dueAt: outcome.assignment.dueAt,
        });
      } catch (error) {
        if (!(error instanceof HttpException)) throw error;
        refuse(error.message);
      }
    }

    // One email per reviewer, after everything is saved. A failure to queue an
    // email does not undo an assignment.
    const byReviewer = new Map<string, typeof created>();
    for (const row of created)
      byReviewer.set(row.reviewerUserId, [...(byReviewer.get(row.reviewerUserId) ?? []), row]);
    let reviewersEmailed = 0;
    for (const rows of byReviewer.values()) {
      const first = rows[0]!;
      const common = {
        to: first.reviewerEmail,
        reviewerName: first.reviewerName,
        conferenceName: conference.name,
        conferenceId,
        organizationId: conference.organizationId,
      };
      try {
        const queued =
          rows.length === 1
            ? await this.notifications.publishReviewerAssigned({
                ...common,
                paperTitle: first.paperTitle,
                roundNumber: first.roundNumber,
                dueAt: first.dueAt ?? 'TBD',
                assignmentId: first.assignmentId,
                idempotencyKey: `reviewer-assignment-${first.assignmentId}`,
              })
            : await this.notifications.publishReviewerAssignedBatch({
                ...common,
                papers: rows.map((row) => ({
                  title: row.paperTitle,
                  submissionNumber: row.submissionNumber,
                  dueAt: row.dueAt,
                })),
                // The same set of new assignments always gives the same key.
                idempotencyKey: `reviewer-assignments-${rows
                  .map((row) => row.assignmentId)
                  .sort()
                  .join('-')
                  .slice(0, 180)}`,
              });
        if (queued) reviewersEmailed += 1;
      } catch {
        // The assignment stands; the reviewer sees it in their list.
      }
    }

    return { data, assigned: created.length, reviewersEmailed };
  }

  /**
   * Who could review a paper, for "Add a reviewer" in the assignment
   * workspace: each reviewer's research fields and load, and why someone
   * cannot be given the paper.
   */
  async candidates(
    userId: string,
    conferenceId: string,
    paperId: string,
    roles: RoleKind[],
  ): Promise<ReviewerCandidates> {
    if (!canCoordinateReview(roles)) {
      throw new ForbiddenException('Insufficient permissions to assign reviewers');
    }
    const conference = await this.conferences.loadConference(userId, conferenceId, roles);
    const now = new Date();
    const conferenceDueAt = phaseClosesAt(conference, 'REVIEW');
    const declarations = isModuleOn(conference.modules, 'conflictDeclaration');

    return withTenantContext(
      { userId, conferenceId, organizationId: conference.organizationId },
      async (tx) => {
        const paper = await tx.paper.findFirst({
          where: { id: paperId, conferenceId },
          select: {
            id: true,
            keywords: true,
            submittedById: true,
            authorships: { select: { userId: true, email: true } },
            reviewRounds: {
              orderBy: { roundNumber: 'desc' },
              take: 1,
              select: {
                assignments: {
                  select: {
                    reviewerUserId: true,
                    status: true,
                    declinedAt: true,
                    declineReason: true,
                  },
                },
              },
            },
          },
        });
        if (!paper) throw new NotFoundException('Paper not found');

        const members = await tx.membership.findMany({
          where: {
            conferenceId,
            scope: 'CONFERENCE',
            roles: { some: { role: 'REVIEWER' } },
            user: { deletedAt: null },
          },
          select: {
            user: { select: { id: true, name: true, email: true, researchFields: true } },
          },
        });
        const reviewerIds = members.map((member) => member.user.id);

        // Their load: what they hold in open review cycles across the conference.
        const work = await tx.reviewerAssignment.findMany({
          where: {
            conferenceId,
            reviewerUserId: { in: reviewerIds },
            status: { notIn: ['DECLINED', 'REPLACED'] },
            paper: { status: { in: ['SUBMITTED', 'UNDER_REVIEW'] } },
            round: { reviewsReleasedAt: null, decisions: { none: {} } },
          },
          select: {
            reviewerUserId: true,
            createdAt: true,
            dueAt: true,
            review: { select: { submittedAt: true } },
            round: { select: { reviewDueAt: true } },
          },
        });
        const load = new Map<string, { assigned: number; outstanding: number; overdue: number }>();
        for (const row of work) {
          const entry = load.get(row.reviewerUserId) ?? { assigned: 0, outstanding: 0, overdue: 0 };
          entry.assigned += 1;
          if (!row.review?.submittedAt) {
            entry.outstanding += 1;
            if (effectiveReviewDeadline(row, row.round.reviewDueAt, conferenceDueAt) < now)
              entry.overdue += 1;
          }
          load.set(row.reviewerUserId, entry);
        }

        const authorIds = new Set(
          [paper.submittedById, ...paper.authorships.map((author) => author.userId)].filter(
            (id): id is string => Boolean(id),
          ),
        );
        const authorEmails = new Set(
          paper.authorships.map((author) => author.email.trim().toLowerCase()),
        );
        const conflictBids = new Set(
          (
            await tx.bid.findMany({
              where: { paperId, reviewerUserId: { in: reviewerIds }, value: 'CONFLICT' },
              select: { reviewerUserId: true },
            })
          ).map((bid) => bid.reviewerUserId),
        );
        const declared = new Set(
          declarations
            ? (
                await tx.conflictOfInterest.findMany({
                  where: {
                    userId: { in: reviewerIds },
                    OR: [{ paperId }, { withUserId: { in: [...authorIds] } }],
                  },
                  select: { userId: true },
                })
              ).map((conflict) => conflict.userId)
            : [],
        );
        const onPaper = new Map(
          (paper.reviewRounds[0]?.assignments ?? []).map((row) => [row.reviewerUserId, row]),
        );
        const keywords = paper.keywords.map((keyword) => keyword.trim().toLowerCase());

        const data = members.map(({ user }) => {
          const current = onPaper.get(user.id);
          const blocked =
            authorIds.has(user.id) || authorEmails.has(user.email.trim().toLowerCase())
              ? { code: 'AUTHOR' as const, message: 'An author of this paper' }
              : declared.has(user.id) || conflictBids.has(user.id)
                ? {
                    code: 'CONFLICT' as const,
                    message: 'Has a conflict of interest with this paper',
                  }
                : current?.status === 'DECLINED' && current.declinedAt
                  ? {
                      code: 'DECLINED' as const,
                      message: current.declineReason
                        ? `Declined this paper: ${current.declineReason}`
                        : 'Declined this paper',
                    }
                  : current && current.status !== 'REPLACED' && current.status !== 'DECLINED'
                    ? { code: 'ON_PAPER' as const, message: 'Already on this paper' }
                    : null;
          const matchedFields = user.researchFields.filter((field) => {
            const wanted = field.trim().toLowerCase();
            return keywords.some(
              (keyword) =>
                keyword === wanted || keyword.includes(wanted) || wanted.includes(keyword),
            );
          });
          return {
            userId: user.id,
            name: user.name,
            email: user.email,
            researchFields: user.researchFields,
            matchedFields,
            ...(load.get(user.id) ?? { assigned: 0, outstanding: 0, overdue: 0 }),
            wasReleased: current?.status === 'REPLACED',
            blocked,
          };
        });
        data.sort(
          (a, b) =>
            Number(Boolean(a.blocked)) - Number(Boolean(b.blocked)) ||
            b.matchedFields.length - a.matchedFields.length ||
            a.outstanding - b.outstanding ||
            a.assigned - b.assigned ||
            a.name.localeCompare(b.name),
        );
        return {
          paperId,
          keywords: paper.keywords,
          minimumReviews: minimumReviewsFor(conference),
          data,
        };
      },
    );
  }

  private async tryCreateAssignment(
    userId: string,
    organizationId: string,
    conferenceId: string,
    round: ReviewRound,
    paperId: string,
    reviewerUserId: string,
    finalReviewDueAt: Date | null,
    explicitDueAt?: Date,
  ): Promise<
    | {
        kind: 'created';
        assignment: CreatedAssignment['assignment'];
        reviewerEmail: string;
        reviewerName: string;
        paperTitle: string;
        submissionNumber: string | null;
        /** True when an earlier row for this reviewer was made active again. */
        putBack: boolean;
      }
    | { kind: 'skipped'; reason: string; assignmentId?: string }
    | { kind: 'failed'; reason: string }
  > {
    const existing = await withTenantContext({ userId, conferenceId }, async (tx) =>
      tx.reviewerAssignment.findFirst({
        where: { roundId: round.id, paperId, reviewerUserId },
      }),
    );

    if (existing?.status === 'DECLINED' && existing.declinedAt) {
      return { kind: 'failed', reason: 'This reviewer declined the paper' };
    }
    // Someone who was taken off the paper can be put back: their old row is
    // made active again, since the database keeps one row per reviewer, paper and cycle.
    const reactivateId = existing?.status === 'REPLACED' ? existing.id : null;
    if (existing && !reactivateId) {
      return {
        kind: 'skipped',
        reason: 'Already assigned in this round',
        assignmentId: existing.id,
      };
    }

    const paper = await withTenantContext({ userId, conferenceId }, async (tx) =>
      tx.paper.findFirst({
        where: { id: paperId, conferenceId, status: { in: ['SUBMITTED', 'UNDER_REVIEW'] } },
      }),
    );

    if (!paper) {
      return { kind: 'skipped', reason: 'Paper is not open for review' };
    }

    const reviewerMembership = await withTenantContext(
      { userId, conferenceId, organizationId },
      async (tx) =>
        tx.membership.findFirst({
          where: {
            userId: reviewerUserId,
            conferenceId,
            scope: 'CONFERENCE',
            roles: { some: { role: 'REVIEWER' } },
          },
          include: { user: { select: { email: true, name: true } } },
        }),
    );

    if (!reviewerMembership) {
      return { kind: 'failed', reason: 'Reviewer not found in this conference' };
    }

    try {
      const created = await withTenantContext(
        { userId, conferenceId, organizationId },
        async (tx) => {
          const coiResult = await this.coiCheck.checkReviewerPaperConflict(
            tx,
            reviewerUserId,
            paperId,
            conferenceId,
          );

          if (coiResult.hasConflict) {
            const detail =
              coiResult.reason === 'AUTHORSHIP'
                ? 'Reviewer is an author of this paper'
                : 'Reviewer has a declared conflict of interest';
            throw new ConflictException(detail);
          }

          const bid = await tx.bid.findUnique({
            where: {
              paperId_reviewerUserId: { paperId, reviewerUserId },
            },
          });

          if (bid?.value === 'CONFLICT') {
            throw new ConflictException('Reviewer bid CONFLICT on this paper');
          }

          const runtime = explicitDueAt ? null : await loadConferenceRuntime(tx, conferenceId);
          const dueAt =
            explicitDueAt ??
            reviewerAssignmentDueAt(
              new Date(),
              finalReviewDueAt,
              runtime?.settings['review.assignmentWindowDays'],
            );
          const assignment = reactivateId
            ? await tx.reviewerAssignment.update({
                where: { id: reactivateId },
                data: {
                  status: 'ASSIGNED',
                  dueAt,
                  releasedAt: null,
                  releaseReason: null,
                  version: { increment: 1 },
                },
              })
            : await tx.reviewerAssignment.create({
                data: {
                  id: generateId(),
                  organizationId,
                  conferenceId,
                  roundId: round.id,
                  paperId,
                  reviewerUserId,
                  status: 'ASSIGNED',
                  dueAt,
                },
              });

          if (paper.status === 'SUBMITTED') {
            await tx.paper.update({
              where: { id: paperId },
              data: { status: 'UNDER_REVIEW' },
            });
          }

          return assignment;
        },
      );

      return {
        kind: 'created',
        assignment: mapReviewerAssignment(created),
        reviewerEmail: reviewerMembership.user.email,
        reviewerName: reviewerMembership.user.name,
        paperTitle: paper.title,
        submissionNumber: paper.submissionNumber,
        putBack: reactivateId !== null,
      };
    } catch (error) {
      if (error instanceof ConflictException) {
        return { kind: 'failed', reason: error.message };
      }
      throw error;
    }
  }
}
