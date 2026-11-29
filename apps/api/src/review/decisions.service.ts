import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { getConfig } from '@openconferences/config/env';
import type {
  Decision,
  DecisionOutcome,
  PaperStatus,
  ReviewRound,
  RoleKind,
} from '@openconferences/db';
import { formatEmailDate, generateId, withTenantContext } from '@openconferences/db';
import type {
  BulkDecisionInput,
  DecisionDto,
  DecisionListDto,
  MakeDecisionInput,
  NotifyDecisionsInput,
  UpdateDecisionRationaleInput,
} from '@openconferences/schemas';
import {
  paginateItems,
  prismaCursorArgs,
  resolveLimit,
  type CursorPaginationOptions,
} from '../common/pagination/cursor';
import type { TransactionClient } from '../common/types/transaction-client';
import { assertScope } from '../common/scope/assert-scope';
import { AuditService } from '../audit/audit.service';
import { NotificationPublisher } from '../messaging/notification.publisher';
import { ConferenceService } from '../tenancy/conference.service';
import { requireModule } from '../tenancy/conference-modules';
import { canCoordinateReview } from '../tenancy/role-hierarchy';
import { mapDecision } from './review.mapper';
import { minimumReviewsFor, reviewCountWarning } from './review-stage';
import { RoundsService } from './rounds.service';
import { RegistrationsService } from '../billing/registrations.service';

const REVISION_OUTCOMES: DecisionOutcome[] = ['MINOR_REVISION', 'MAJOR_REVISION'];

type PaperForDecision = {
  id: string;
  organizationId: string;
  conferenceId: string;
  title: string;
  submissionNumber?: string | null;
  status: PaperStatus;
  version: number;
  authorships: Array<{
    email: string;
    fullName: string;
    isCorresponding: boolean;
    userId: string | null;
  }>;
};

@Injectable()
export class DecisionsService {
  constructor(
    private readonly conferences: ConferenceService,
    private readonly rounds: RoundsService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationPublisher,
    private readonly registrations: RegistrationsService,
  ) {}

  async listDecisions(
    userId: string,
    conferenceId: string,
    roles: RoleKind[],
    options: CursorPaginationOptions & { roundId?: string; outcome?: DecisionOutcome } = {},
  ): Promise<DecisionListDto> {
    if (!canCoordinateReview(roles)) {
      throw new ForbiddenException('Insufficient permissions to list decisions');
    }

    const conference = await this.conferences.loadConference(userId, conferenceId, roles);
    const limit = resolveLimit(options.limit);

    const rows = await withTenantContext(
      { userId, conferenceId, organizationId: conference.organizationId },
      async (tx) =>
        tx.decision.findMany({
          where: {
            conferenceId,
            ...(options.roundId ? { roundId: options.roundId } : {}),
            ...(options.outcome ? { outcome: options.outcome } : {}),
          },
          include: {
            paper: { select: { title: true, submissionNumber: true, submittedAt: true } },
            round: { select: { roundNumber: true } },
          },
          orderBy: { createdAt: 'desc' },
          ...prismaCursorArgs(options, limit),
        }),
    );

    const page = paginateItems(rows, limit, (row) => row.id);

    return {
      data: page.data.map((d) => ({
        ...mapDecision(d),
        paperTitle: d.paper.title,
        paperSubmittedAt: d.paper.submittedAt?.toISOString() ?? null,
        submissionNumber: d.paper.submissionNumber,
        roundNumber: d.round.roundNumber,
      })),
      roundId: options.roundId,
      nextCursor: page.nextCursor,
    };
  }

  async getPaperDecision(
    userId: string,
    conferenceId: string,
    paperId: string,
    roles: RoleKind[],
    roundId?: string,
  ): Promise<DecisionDto> {
    const conference = await this.conferences.loadConference(userId, conferenceId, roles);
    const paper = await this.loadPaper(userId, conferenceId, paperId);

    const privileged = canCoordinateReview(roles);
    const isAuthor =
      paper.submittedById === userId || paper.authorships.some((a) => a.userId === userId);

    if (!privileged && !isAuthor) {
      throw new ForbiddenException('Insufficient permissions to view decision');
    }

    const decision = await withTenantContext(
      { userId, conferenceId, organizationId: conference.organizationId },
      async (tx) =>
        tx.decision.findFirst({
          where: {
            paperId,
            conferenceId,
            ...(roundId ? { roundId } : {}),
          },
          orderBy: { createdAt: 'desc' },
        }),
    );

    if (!decision) {
      throw new NotFoundException('Decision not found');
    }

    if (!privileged && !decision.notifiedAt) {
      throw new NotFoundException('Decision not found');
    }

    return mapDecision(decision);
  }

  async makeDecision(
    userId: string,
    conferenceId: string,
    paperId: string,
    input: MakeDecisionInput,
    roles: RoleKind[],
  ) {
    if (!canCoordinateReview(roles)) {
      throw new ForbiddenException('Insufficient permissions to make decisions');
    }

    const conference = await this.conferences.loadConference(userId, conferenceId, roles);
    if (REVISION_OUTCOMES.includes(input.outcome)) requireModule(conference, 'revisions');
    const round = input.roundId
      ? await this.rounds.loadRound(userId, conferenceId, input.roundId, roles)
      : undefined;

    const result = await this.applyDecisionInTransaction(
      userId,
      conference.organizationId,
      conferenceId,
      paperId,
      round,
      input.outcome,
      input.rationale ?? null,
      input.version,
    );

    await this.audit.log({
      actorUserId: userId,
      organizationId: conference.organizationId,
      conferenceId,
      action: 'decision.made',
      entity: 'Decision',
      entityId: result.decision.id,
      diff: {
        paperId,
        roundId: result.decision.roundId,
        outcome: input.outcome,
      },
    });

    if (input.outcome === 'ACCEPT') {
      await this.registrations.openRegistration(
        conference.organizationId,
        conferenceId,
        paperId,
        userId,
      );
    }
    if (input.notify !== false) {
      await this.notifyDecisionAuthors(userId, conference.name, [result.paper], [result.decision]);
    }

    return {
      decision: mapDecision(result.decision),
      nextRound: null,
      warnings: result.warnings,
      message: 'Decision recorded successfully',
    };
  }

  /** Edit the message to authors. Allowed only until the decision is sent. */
  async updateRationale(
    userId: string,
    conferenceId: string,
    decisionId: string,
    input: UpdateDecisionRationaleInput,
    roles: RoleKind[],
  ): Promise<DecisionDto> {
    if (!canCoordinateReview(roles)) {
      throw new ForbiddenException('Insufficient permissions to edit decisions');
    }

    const conference = await this.conferences.loadConference(userId, conferenceId, roles);
    const rationale = input.rationale?.trim() || null;

    const decision = await withTenantContext(
      { userId, conferenceId, organizationId: conference.organizationId },
      async (tx) => {
        const existing = await tx.decision.findFirst({ where: { id: decisionId, conferenceId } });
        if (!existing) throw new NotFoundException('Decision not found');
        if (existing.notifiedAt) {
          throw new ConflictException(
            'This decision has already been sent to the author and can no longer be edited',
          );
        }
        // The guard is repeated in the write so a send that lands in between wins.
        const updated = await tx.decision.updateMany({
          where: { id: decisionId, conferenceId, version: input.version, notifiedAt: null },
          data: { rationale, version: { increment: 1 } },
        });
        if (updated.count !== 1) {
          throw new ConflictException('Decision was modified by another request');
        }
        const saved = await tx.decision.findFirst({ where: { id: decisionId, conferenceId } });
        if (!saved) throw new NotFoundException('Decision not found');
        return saved;
      },
    );

    await this.audit.log({
      actorUserId: userId,
      organizationId: conference.organizationId,
      conferenceId,
      action: 'decision.rationale_updated',
      entity: 'Decision',
      entityId: decision.id,
      diff: {
        paperId: decision.paperId,
        roundId: decision.roundId,
        hasRationale: Boolean(rationale),
      },
    });

    return mapDecision(decision);
  }

  async bulkDecide(
    userId: string,
    conferenceId: string,
    roundId: string | undefined,
    input: BulkDecisionInput,
    roles: RoleKind[],
  ) {
    if (!canCoordinateReview(roles)) {
      throw new ForbiddenException('Insufficient permissions to make decisions');
    }

    void roundId;
    const conference = await this.conferences.loadConference(userId, conferenceId, roles);
    if (input.items.some((item) => REVISION_OUTCOMES.includes(item.outcome))) {
      requireModule(conference, 'revisions');
    }

    const paperIds = input.items.map((item) => item.paperId);
    if (new Set(paperIds).size !== paperIds.length) {
      throw new BadRequestException('Duplicate paper IDs in bulk decision request');
    }

    const successes: Array<{ decision: Decision; paper: PaperForDecision }> = [];
    const failures: Array<{ paperId: string; reason: string }> = [];

    for (const item of input.items) {
      try {
        const paper = await this.loadPaper(userId, conferenceId, item.paperId);
        const result = await this.applyDecisionInTransaction(
          userId,
          conference.organizationId,
          conferenceId,
          item.paperId,
          undefined,
          item.outcome,
          item.rationale ?? null,
          paper.version,
        );
        successes.push({ decision: result.decision, paper: result.paper });
      } catch (error) {
        failures.push({
          paperId: item.paperId,
          reason: error instanceof Error ? error.message : 'Decision failed',
        });
      }
    }

    for (const { decision } of successes) {
      await this.audit.log({
        actorUserId: userId,
        organizationId: conference.organizationId,
        conferenceId,
        action: 'decision.made',
        entity: 'Decision',
        entityId: decision.id,
        diff: {
          paperId: decision.paperId,
          roundId: decision.roundId,
          outcome: decision.outcome,
          bulk: true,
        },
      });
    }

    for (const { decision, paper } of successes) {
      if (decision.outcome === 'ACCEPT') {
        await this.registrations.openRegistration(
          conference.organizationId,
          conferenceId,
          paper.id,
          userId,
        );
      }
    }

    if (input.notify !== false && successes.length) {
      await this.notifyDecisionAuthors(
        userId,
        conference.name,
        successes.map((row) => row.paper),
        successes.map((row) => row.decision),
      );
    }

    return {
      data: successes.map((row) => mapDecision(row.decision)),
      failures,
      message: `${successes.length} decision(s) recorded successfully`,
    };
  }

  async notifyDecisions(
    userId: string,
    conferenceId: string,
    roundId: string,
    input: NotifyDecisionsInput,
    roles: RoleKind[],
  ) {
    if (!canCoordinateReview(roles)) {
      throw new ForbiddenException('Insufficient permissions to notify decisions');
    }

    const conference = await this.conferences.loadConference(userId, conferenceId, roles);
    await this.rounds.loadRound(userId, conferenceId, roundId, roles);

    const decisions = await withTenantContext(
      { userId, conferenceId, organizationId: conference.organizationId },
      async (tx) =>
        tx.decision.findMany({
          where: {
            conferenceId,
            roundId,
            ...(input.paperIds?.length ? { paperId: { in: input.paperIds } } : {}),
          },
          include: {
            paper: {
              include: {
                authorships: {
                  where: { isCorresponding: true },
                  select: { email: true, fullName: true, isCorresponding: true, userId: true },
                },
              },
            },
          },
        }),
    );

    if (decisions.length === 0) {
      throw new NotFoundException('No decisions found to notify');
    }

    for (const decision of decisions) {
      if (decision.outcome === 'ACCEPT') {
        await this.registrations.openRegistration(
          conference.organizationId,
          conferenceId,
          decision.paperId,
          userId,
        );
      }
    }

    await this.notifyDecisionAuthors(
      userId,
      conference.name,
      decisions.map((d) => d.paper),
      decisions,
    );

    return {
      notifiedCount: decisions.length,
      message: 'Decision notifications sent',
    };
  }

  private async applyDecisionInTransaction(
    userId: string,
    organizationId: string,
    conferenceId: string,
    paperId: string,
    round: ReviewRound | undefined,
    outcome: DecisionOutcome,
    rationale: string | null,
    paperVersion: number,
  ) {
    try {
      return await withTenantContext({ userId, conferenceId, organizationId }, async (tx) => {
        // Serialize initial cycle creation and paper version changes together.
        await tx.$queryRaw`SELECT id FROM papers WHERE id=${paperId}::uuid AND "conferenceId"=${conferenceId}::uuid FOR UPDATE`;
        const paper = await tx.paper.findFirst({
          where: { id: paperId, conferenceId },
          include: {
            authorships: {
              where: { isCorresponding: true },
              select: { email: true, fullName: true, isCorresponding: true, userId: true },
            },
          },
        });

        if (!paper) {
          throw new NotFoundException('Paper not found');
        }

        assertScope(paper, { conferenceId });

        if (paper.version !== paperVersion) {
          throw new ConflictException('Paper was modified by another request');
        }

        if (paper.status === 'DRAFT') throw new ConflictException('Cannot decide on a draft paper');
        if (paper.status === 'WITHDRAWN' || paper.status === 'WITHDRAWN_NONPAYMENT')
          throw new ConflictException('Cannot decide on a withdrawn paper');
        if (round) {
          const latest = await tx.reviewRound.findFirst({
            where: { paperId, conferenceId },
            orderBy: { roundNumber: 'desc' },
            select: { id: true },
          });
          if (latest?.id !== round.id) {
            throw new ConflictException('Only the current review cycle can receive a decision');
          }
        }
        const cycle =
          round ??
          (await this.rounds.ensureOpenCycle(tx, {
            organizationId,
            conferenceId,
            paperId,
            ...(await tx.conference.findUniqueOrThrow({
              where: { id: conferenceId },
              select: { reviewDueAt: true, rebuttalDueAt: true },
            })),
          }));
        return this.createDecisionAndUpdatePaper(
          tx,
          userId,
          organizationId,
          conferenceId,
          paper,
          cycle,
          outcome,
          rationale,
        );
      });
    } catch (error) {
      if (error instanceof Error && error.message.includes('Unique constraint')) {
        throw new ConflictException('A decision already exists for this paper in this round');
      }
      throw error;
    }
  }

  private async createDecisionAndUpdatePaper(
    tx: TransactionClient,
    userId: string,
    organizationId: string,
    conferenceId: string,
    paper: PaperForDecision,
    round: ReviewRound,
    outcome: DecisionOutcome,
    rationale: string | null,
  ): Promise<{ decision: Decision; paper: PaperForDecision; warnings: string[] }> {
    if (paper.status === 'WITHDRAWN' || paper.status === 'WITHDRAWN_NONPAYMENT') {
      throw new ConflictException('Cannot decide on a withdrawn paper');
    }

    if (round.paperId !== paper.id) {
      throw new ConflictException('Review cycle does not belong to this paper');
    }

    const decision = await tx.decision.create({
      data: {
        id: generateId(),
        organizationId,
        conferenceId,
        paperId: paper.id,
        roundId: round.id,
        decidedById: userId,
        outcome,
        rationale,
        version: 1,
      },
    });

    const submittedReviewCount = await tx.review.count({
      where: { roundId: round.id, conferenceId, submittedAt: { not: null } },
    });
    const conference = await tx.conference.findUniqueOrThrow({
      where: { id: conferenceId },
      select: { reviewConfig: true, settings: true },
    });
    const warning = reviewCountWarning(submittedReviewCount, minimumReviewsFor(conference));

    const nextPaperStatus: PaperStatus = REVISION_OUTCOMES.includes(outcome)
      ? 'UNDER_REVIEW'
      : 'DECISION_MADE';

    await tx.paper.update({
      where: { id: paper.id },
      data: {
        status: nextPaperStatus,
        version: { increment: 1 },
      },
    });

    if (outcome !== 'ACCEPT') {
      await tx.registration.updateMany({
        where: {
          paperId: paper.id,
          status: { notIn: ['CANCELLED', 'REFUNDED', 'DISCARDED_NONPAYMENT'] },
        },
        data: { status: 'CANCELLED', version: { increment: 1 } },
      });
    }
    return { decision, paper, warnings: warning ? [warning] : [] };
  }

  private async loadPaper(userId: string, conferenceId: string, paperId: string) {
    const paper = await withTenantContext({ userId, conferenceId }, async (tx) =>
      tx.paper.findFirst({
        where: { id: paperId, conferenceId },
        include: { authorships: true },
      }),
    );

    if (!paper) {
      throw new NotFoundException('Paper not found');
    }

    assertScope(paper, { conferenceId });
    return paper;
  }

  private async notifyDecisionAuthors(
    userId: string,
    conferenceName: string,
    papers: Array<PaperForDecision>,
    decisions: Array<Pick<Decision, 'id' | 'paperId' | 'roundId' | 'outcome' | 'rationale'>>,
  ) {
    const now = new Date();
    const decisionIds = decisions.map((d) => d.id);

    const firstPaper = papers[0];
    if (!firstPaper || decisions.length === 0) return;
    const { conferenceId, organizationId } = firstPaper;
    await withTenantContext(
      { userId, conferenceId, organizationId },
      async (tx) => {
        for (const decision of decisions) {
          const latest = await tx.decision.findFirst({
            where: { paperId: decision.paperId, conferenceId },
            orderBy: [{ round: { roundNumber: 'desc' } }, { createdAt: 'desc' }],
          });
          const currentPaper = await tx.paper.findFirst({
            where: { id: decision.paperId, conferenceId },
          });
          if (
            latest?.id !== decision.id ||
            !currentPaper ||
            ['WITHDRAWN', 'WITHDRAWN_NONPAYMENT'].includes(currentPaper.status)
          ) {
            throw new ConflictException(
              'Only the current decision of an active paper can be released',
            );
          }
        }
        const updated = await tx.decision.updateMany({
          where: { id: { in: decisionIds }, conferenceId },
          data: { notifiedAt: now },
        });
        if (updated.count !== decisionIds.length) {
          throw new ConflictException('Could not release all decisions to authors');
        }
        const rounds = await tx.reviewRound.findMany({
          where: { id: { in: decisions.map((decision) => decision.roundId) }, conferenceId },
          select: { id: true, revisionDueAt: true },
        });
        const revisionDueByRound = new Map(rounds.map((round) => [round.id, round.revisionDueAt]));

        for (const decision of decisions) {
          const paper = papers.find((p) => p.id === decision.paperId);
          if (!paper) continue;

          const corresponding =
            paper.authorships.find((a) => a.isCorresponding) ?? paper.authorships[0];
          if (!corresponding?.email)
            throw new ConflictException('Paper has no corresponding author email');

          const outcomeLabel = this.outcomeLabel(decision.outcome);
          const title = paper.title;

          await this.notifications.publishDecisionNotified(
            {
              to: corresponding.email,
              conferenceId: paper.conferenceId,
              organizationId: paper.organizationId,
              paperTitle: title,
              conferenceName,
              authorName: corresponding.fullName,
              submissionNumber: paper.submissionNumber || paper.id,
              registrationUrl: `${getConfig().webUrl.replace(/\/$/, '')}/dashboard/conferences/${paper.conferenceId}/submissions/${paper.id}?section=registration`,
              paperUrl: `${getConfig().webUrl.replace(/\/$/, '')}/dashboard/conferences/${paper.conferenceId}/submissions/${paper.id}`,
              outcomeLabel,
              rationaleBlock: decision.rationale?.trim()
                ? `Committee note: ${decision.rationale.trim()}`
                : '',
              acceptBlock: this.decisionNextSteps(
                decision.outcome,
                revisionDueByRound.get(decision.roundId) ?? null,
              ),
              decisionId: decision.id,
              idempotencyKey: `decision-${decision.paperId}-${decision.roundId}`,
            },
            tx,
          );
        }
      },
      { timeout: 30000 },
    );
  }

  private decisionNextSteps(outcome: DecisionOutcome, revisionDueAt: Date | null): string {
    if (outcome === 'ACCEPT') {
      return 'Next steps: upload your camera-ready version and complete conference registration before the deadline.';
    }
    if (outcome === 'REJECT') {
      return 'Thank you for your submission. We encourage you to consider the reviewer feedback when preparing future work.';
    }
    const deadline = revisionDueAt ? ` before ${formatEmailDate(revisionDueAt)}` : '';
    return `Next steps: upload a revised PDF on this submission${deadline}.`;
  }

  private outcomeLabel(outcome: DecisionOutcome): string {
    const labels: Record<DecisionOutcome, string> = {
      ACCEPT: 'Accept',
      // Shown to authors in the decision email.
      REJECT: 'Not accepted',
      MINOR_REVISION: 'Minor revision',
      MAJOR_REVISION: 'Major revision',
    };
    return labels[outcome];
  }
}
