import { ReviewerOverviewService } from './reviewer-overview.service';
import { ReviewCoordinationService } from './coordination.service';
import { Controller, Header, NotFoundException, UseGuards } from '@nestjs/common';
import { TsRestHandler, tsRestHandler } from '@ts-rest/nest';
import { reviewContract } from '@openconferences/contracts';
import type { RoleKind } from '@openconferences/db';
import { AuthGuard } from '../common/guards/auth.guard';
import { MembershipGuard } from '../common/guards/membership.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RoleGrants } from '../common/decorators/role-grants.decorator';
import { RequireReviewCoordination } from '../common/decorators/require-review-coordination.decorator';
import { RequireRole } from '../common/decorators/require-role.decorator';
import { RequireMfa } from '../common/decorators/require-mfa.decorator';
import { RequireMembership } from '../common/decorators/require-membership.decorator';
import type { AuthUser } from '../auth/auth.types';
import { AssignmentsService } from './assignments.service';
import { BidsService, CoiService } from './bids.service';
import { InvitationsService } from './invitations.service';
import { RebuttalsService } from './rebuttals.service';
import { ReviewFormService } from './review-form.service';
import { DecisionsService } from './decisions.service';
import { ReviewsService } from './reviews.service';
import { RoundsService } from './rounds.service';

@Controller()
@UseGuards(AuthGuard, MembershipGuard)
export class ReviewController {
  constructor(
    private readonly reviewerOverview: ReviewerOverviewService,
    private readonly coordination: ReviewCoordinationService,
    private readonly rounds: RoundsService,
    private readonly invitations: InvitationsService,
    private readonly bids: BidsService,
    private readonly coi: CoiService,
    private readonly assignments: AssignmentsService,
    private readonly reviews: ReviewsService,
    private readonly rebuttals: RebuttalsService,
    private readonly reviewForms: ReviewFormService,
    private readonly decisions: DecisionsService,
  ) {}

  @TsRestHandler(reviewContract.getReviewerOverview)
  @RequireReviewCoordination()
  @RequireMembership()
  getReviewerOverview(@CurrentUser() user: AuthUser, @RoleGrants() roles: RoleKind[]) {
    return tsRestHandler(reviewContract.getReviewerOverview, async ({ params, query }) => ({
      status: 200 as const,
      body: await this.reviewerOverview.overview(user.id, params.conferenceId, roles, query),
    }));
  }

  @TsRestHandler(reviewContract.previewReviewerDigest)
  @RequireReviewCoordination()
  @RequireMembership()
  previewReviewerDigest(@CurrentUser() user: AuthUser, @RoleGrants() roles: RoleKind[]) {
    return tsRestHandler(reviewContract.previewReviewerDigest, async ({ params, body }) => ({
      status: 200 as const,
      body: await this.reviewerOverview.preview(
        user.id,
        params.conferenceId,
        params.reviewerUserId,
        roles,
        body.assignments,
      ),
    }));
  }

  @TsRestHandler(reviewContract.sendReviewerDigest)
  @RequireReviewCoordination()
  @RequireMembership()
  sendReviewerDigest(@CurrentUser() user: AuthUser, @RoleGrants() roles: RoleKind[]) {
    return tsRestHandler(reviewContract.sendReviewerDigest, async ({ params, body }) => ({
      status: 200 as const,
      body: await this.reviewerOverview.send(
        user.id,
        params.conferenceId,
        params.reviewerUserId,
        roles,
        body,
      ),
    }));
  }

  @TsRestHandler(reviewContract.getCoordination)
  @RequireReviewCoordination()
  @RequireMembership()
  getCoordination(@CurrentUser() user: AuthUser, @RoleGrants() roles: RoleKind[]) {
    return tsRestHandler(reviewContract.getCoordination, async ({ params, query }) => ({
      status: 200 as const,
      body: await this.coordination.snapshot(user.id, params.conferenceId, roles, query),
    }));
  }

  @TsRestHandler(reviewContract.exportAssignments)
  @RequireReviewCoordination()
  @RequireMembership()
  exportAssignments(@CurrentUser() user: AuthUser, @RoleGrants() roles: RoleKind[]) {
    return tsRestHandler(reviewContract.exportAssignments, async ({ params }) => ({
      status: 200 as const,
      body: await this.coordination.exportCsv(user.id, params.conferenceId, roles),
    }));
  }

  @TsRestHandler(reviewContract.listAssignmentHistory)
  @RequireReviewCoordination()
  @RequireMembership()
  listAssignmentHistory(@CurrentUser() user: AuthUser, @RoleGrants() roles: RoleKind[]) {
    return tsRestHandler(reviewContract.listAssignmentHistory, async ({ params }) => ({
      status: 200 as const,
      body: await this.coordination.history(user.id, params.conferenceId, params.paperId, roles),
    }));
  }

  @TsRestHandler(reviewContract.getCoordinationSummary)
  @RequireReviewCoordination()
  @RequireMembership()
  getCoordinationSummary(@CurrentUser() user: AuthUser, @RoleGrants() roles: RoleKind[]) {
    return tsRestHandler(reviewContract.getCoordinationSummary, async ({ params }) => ({
      status: 200 as const,
      body: await this.coordination.summary(user.id, params.conferenceId, roles),
    }));
  }

  @TsRestHandler(reviewContract.interveneAssignment)
  @RequireReviewCoordination()
  @RequireMembership()
  interveneAssignment(@CurrentUser() user: AuthUser, @RoleGrants() roles: RoleKind[]) {
    return tsRestHandler(reviewContract.interveneAssignment, async ({ params, body }) => ({
      status: 200 as const,
      body: await this.coordination.intervene(
        user.id,
        params.conferenceId,
        params.assignmentId,
        body,
        roles,
      ),
    }));
  }

  @TsRestHandler(reviewContract.listRounds)
  @RequireMembership()
  listRounds(@CurrentUser() user: AuthUser, @RoleGrants() roles: RoleKind[]) {
    return tsRestHandler(reviewContract.listRounds, async ({ params, query }) => {
      const result = await this.rounds.list(user.id, params.conferenceId, roles, query);
      return { status: 200 as const, body: result };
    });
  }

  @TsRestHandler(reviewContract.listReviewProgress)
  @RequireReviewCoordination()
  @RequireMembership()
  listReviewProgress(@CurrentUser() user: AuthUser, @RoleGrants() roles: RoleKind[]) {
    return tsRestHandler(reviewContract.listReviewProgress, async ({ params }) => {
      const result = await this.rounds.listProgress(user.id, params.conferenceId, roles);
      return { status: 200 as const, body: result };
    });
  }

  @TsRestHandler(reviewContract.updateRound)
  @RequireReviewCoordination()
  @RequireMembership()
  updateRound(@CurrentUser() user: AuthUser, @RoleGrants() roles: RoleKind[]) {
    return tsRestHandler(reviewContract.updateRound, async ({ params, body }) => {
      const round = await this.rounds.update(
        user.id,
        params.conferenceId,
        params.roundId,
        body,
        roles,
      );
      return { status: 200 as const, body: round };
    });
  }

  @TsRestHandler(reviewContract.listInvitations)
  @RequireReviewCoordination()
  @RequireMembership()
  listInvitations(@CurrentUser() user: AuthUser, @RoleGrants() roles: RoleKind[]) {
    return tsRestHandler(reviewContract.listInvitations, async ({ params, query }) => {
      const result = await this.invitations.list(user.id, params.conferenceId, roles, query);
      return { status: 200 as const, body: result };
    });
  }

  @TsRestHandler(reviewContract.issueInvitation)
  @Header('Cache-Control', 'no-store')
  @RequireReviewCoordination()
  @RequireMembership()
  issueInvitation(@CurrentUser() user: AuthUser, @RoleGrants() roles: RoleKind[]) {
    return tsRestHandler(reviewContract.issueInvitation, async ({ params, body }) => {
      const invitation = await this.invitations.issue(user.id, params.conferenceId, body, roles);
      return { status: 201 as const, body: invitation };
    });
  }

  @TsRestHandler(reviewContract.resendInvitation)
  @RequireReviewCoordination()
  @RequireMembership()
  resendInvitation(@CurrentUser() user: AuthUser, @RoleGrants() roles: RoleKind[]) {
    return tsRestHandler(reviewContract.resendInvitation, async ({ params }) => {
      const result = await this.invitations.resend(
        user.id,
        params.conferenceId,
        params.invitationId,
        roles,
      );
      return { status: 200 as const, body: result };
    });
  }

  @TsRestHandler(reviewContract.invitationOperation)
  @Header('Cache-Control', 'no-store')
  @RequireReviewCoordination()
  @RequireMembership()
  invitationOperation(@CurrentUser() user: AuthUser, @RoleGrants() roles: RoleKind[]) {
    return tsRestHandler(reviewContract.invitationOperation, async ({ params, body }) => ({
      status: 200 as const,
      body: await this.invitations.operate(
        user.id,
        params.conferenceId,
        params.invitationId,
        body,
        roles,
      ),
    }));
  }

  @TsRestHandler(reviewContract.invitationLink)
  @Header('Cache-Control', 'no-store')
  @RequireReviewCoordination()
  @RequireMembership()
  invitationLink(@CurrentUser() user: AuthUser, @RoleGrants() roles: RoleKind[]) {
    return tsRestHandler(reviewContract.invitationLink, async ({ params }) => {
      const result = await this.invitations.link(
        user.id,
        params.conferenceId,
        params.invitationId,
        roles,
      );
      return { status: 200 as const, body: result };
    });
  }

  @TsRestHandler(reviewContract.revokeInvitation)
  @RequireReviewCoordination()
  @RequireMembership()
  revokeInvitation(@CurrentUser() user: AuthUser, @RoleGrants() roles: RoleKind[]) {
    return tsRestHandler(reviewContract.revokeInvitation, async ({ params }) => {
      await this.invitations.revoke(user.id, params.conferenceId, params.invitationId, roles);
      return { status: 204 as const, body: undefined };
    });
  }

  @TsRestHandler(reviewContract.listBids)
  @RequireReviewCoordination()
  @RequireMembership()
  listBids(@CurrentUser() user: AuthUser, @RoleGrants() roles: RoleKind[]) {
    return tsRestHandler(reviewContract.listBids, async ({ params, query }) => {
      const result = await this.bids.list(user.id, params.conferenceId, roles, query);
      return { status: 200 as const, body: result };
    });
  }

  @TsRestHandler(reviewContract.getPaperPool)
  @RequireMembership()
  getPaperPool(@CurrentUser() user: AuthUser, @RoleGrants() roles: RoleKind[]) {
    return tsRestHandler(reviewContract.getPaperPool, async ({ params, query }) => {
      const result = await this.bids.getPaperPool(user.id, params.conferenceId, roles, query);
      return { status: 200 as const, body: result };
    });
  }

  @TsRestHandler(reviewContract.upsertBid)
  @RequireRole('REVIEWER')
  @RequireMembership()
  upsertBid(@CurrentUser() user: AuthUser, @RoleGrants() roles: RoleKind[]) {
    return tsRestHandler(reviewContract.upsertBid, async ({ params, body }) => {
      const bid = await this.bids.upsert(user.id, params.conferenceId, params.paperId, body, roles);
      return { status: 200 as const, body: bid };
    });
  }

  @TsRestHandler(reviewContract.listCoi)
  @RequireMembership()
  listCoi(@CurrentUser() user: AuthUser, @RoleGrants() roles: RoleKind[]) {
    return tsRestHandler(reviewContract.listCoi, async ({ params, query }) => {
      const result = await this.coi.list(user.id, params.conferenceId, roles, query);
      return { status: 200 as const, body: result };
    });
  }

  @TsRestHandler(reviewContract.listCoiDeclareTargets)
  @RequireMembership()
  listCoiDeclareTargets(@CurrentUser() user: AuthUser, @RoleGrants() roles: RoleKind[]) {
    return tsRestHandler(reviewContract.listCoiDeclareTargets, async ({ params }) => {
      const result = await this.coi.listDeclareTargets(user.id, params.conferenceId, roles);
      return { status: 200 as const, body: result };
    });
  }

  @TsRestHandler(reviewContract.declareCoi)
  @RequireMembership()
  declareCoi(@CurrentUser() user: AuthUser, @RoleGrants() roles: RoleKind[]) {
    return tsRestHandler(reviewContract.declareCoi, async ({ params, body }) => {
      const coi = await this.coi.declare(user.id, params.conferenceId, body, roles);
      return { status: 201 as const, body: coi };
    });
  }

  @TsRestHandler(reviewContract.deleteCoi)
  @RequireMembership()
  deleteCoi(@CurrentUser() user: AuthUser, @RoleGrants() roles: RoleKind[]) {
    return tsRestHandler(reviewContract.deleteCoi, async ({ params }) => {
      await this.coi.remove(user.id, params.conferenceId, params.coiId, roles);
      return { status: 204 as const, body: undefined };
    });
  }

  @TsRestHandler(reviewContract.listAssignments)
  @RequireReviewCoordination()
  @RequireMembership()
  listAssignments(@CurrentUser() user: AuthUser, @RoleGrants() roles: RoleKind[]) {
    return tsRestHandler(reviewContract.listAssignments, async ({ params, query }) => {
      const result = await this.assignments.list(
        user.id,
        params.conferenceId,
        params.roundId,
        roles,
        query,
      );
      return { status: 200 as const, body: result };
    });
  }

  @TsRestHandler(reviewContract.copyAssignmentsFromPreviousRound)
  @RequireReviewCoordination()
  @RequireMembership()
  copyAssignmentsFromPreviousRound(@CurrentUser() user: AuthUser, @RoleGrants() roles: RoleKind[]) {
    return tsRestHandler(
      reviewContract.copyAssignmentsFromPreviousRound,
      async ({ params, body }) => {
        const result = await this.assignments.copyFromPreviousRound(
          user.id,
          params.conferenceId,
          params.roundId,
          body,
          roles,
        );
        return { status: 200 as const, body: result };
      },
    );
  }

  @TsRestHandler(reviewContract.createAssignment)
  @RequireReviewCoordination()
  @RequireMembership()
  createAssignment(@CurrentUser() user: AuthUser, @RoleGrants() roles: RoleKind[]) {
    return tsRestHandler(reviewContract.createAssignment, async ({ params, body }) => {
      const result = await this.assignments.assign(
        user.id,
        params.conferenceId,
        params.paperId,
        body,
        roles,
      );
      return { status: 201 as const, body: result };
    });
  }

  @TsRestHandler(reviewContract.deleteAssignment)
  @RequireReviewCoordination()
  @RequireMembership()
  deleteAssignment(@CurrentUser() user: AuthUser, @RoleGrants() roles: RoleKind[]) {
    return tsRestHandler(reviewContract.deleteAssignment, async ({ params }) => {
      await this.assignments.unassign(user.id, params.conferenceId, params.assignmentId, roles);
      return { status: 204 as const, body: undefined };
    });
  }

  @TsRestHandler(reviewContract.listMyAssignments)
  @RequireRole('REVIEWER')
  @RequireMembership()
  listMyAssignments(@CurrentUser() user: AuthUser, @RoleGrants() roles: RoleKind[]) {
    return tsRestHandler(reviewContract.listMyAssignments, async ({ params, query }) => {
      const result = await this.reviews.listMyAssignments(
        user.id,
        params.conferenceId,
        roles,
        query,
      );
      return { status: 200 as const, body: result };
    });
  }

  @TsRestHandler(reviewContract.getAssignmentReview)
  @RequireRole('REVIEWER')
  @RequireMembership()
  getAssignmentReview(@CurrentUser() user: AuthUser, @RoleGrants() roles: RoleKind[]) {
    return tsRestHandler(reviewContract.getAssignmentReview, async ({ params }) => {
      const review = await this.reviews.getReview(
        user.id,
        params.conferenceId,
        params.assignmentId,
        roles,
      );
      return { status: 200 as const, body: review };
    });
  }

  @TsRestHandler(reviewContract.assignMany)
  @RequireReviewCoordination()
  @RequireMembership()
  assignMany(@CurrentUser() user: AuthUser, @RoleGrants() roles: RoleKind[]) {
    return tsRestHandler(reviewContract.assignMany, async ({ params, body }) => {
      const result = await this.assignments.assignMany(user.id, params.conferenceId, body, roles);
      return { status: 200 as const, body: result };
    });
  }

  @TsRestHandler(reviewContract.listReviewerCandidates)
  @RequireReviewCoordination()
  @RequireMembership()
  listReviewerCandidates(@CurrentUser() user: AuthUser, @RoleGrants() roles: RoleKind[]) {
    return tsRestHandler(reviewContract.listReviewerCandidates, async ({ params }) => {
      const result = await this.assignments.candidates(
        user.id,
        params.conferenceId,
        params.paperId,
        roles,
      );
      return { status: 200 as const, body: result };
    });
  }

  @TsRestHandler(reviewContract.declineAssignment)
  @RequireRole('REVIEWER')
  @RequireMembership()
  declineAssignment(@CurrentUser() user: AuthUser, @RoleGrants() roles: RoleKind[]) {
    return tsRestHandler(reviewContract.declineAssignment, async ({ params, body }) => {
      const result = await this.reviews.declineAssignment(
        user.id,
        params.conferenceId,
        params.assignmentId,
        body.reason,
        roles,
      );
      return { status: 200 as const, body: result };
    });
  }

  @TsRestHandler(reviewContract.saveAssignmentReview)
  @RequireRole('REVIEWER')
  @RequireMembership()
  saveAssignmentReview(@CurrentUser() user: AuthUser, @RoleGrants() roles: RoleKind[]) {
    return tsRestHandler(reviewContract.saveAssignmentReview, async ({ params, body }) => {
      const review = await this.reviews.saveReview(
        user.id,
        params.conferenceId,
        params.assignmentId,
        body,
        roles,
      );
      return { status: 200 as const, body: review };
    });
  }

  @TsRestHandler(reviewContract.submitAssignmentReview)
  @RequireRole('REVIEWER')
  @RequireMembership()
  submitAssignmentReview(@CurrentUser() user: AuthUser, @RoleGrants() roles: RoleKind[]) {
    return tsRestHandler(reviewContract.submitAssignmentReview, async ({ params, body }) => {
      const result = await this.reviews.submitReview(
        user.id,
        params.conferenceId,
        params.assignmentId,
        body,
        roles,
      );
      return { status: 200 as const, body: result };
    });
  }

  @TsRestHandler(reviewContract.listPaperReviews)
  @RequireMembership()
  listPaperReviews(@CurrentUser() user: AuthUser, @RoleGrants() roles: RoleKind[]) {
    return tsRestHandler(reviewContract.listPaperReviews, async ({ params, query }) => {
      const result = await this.reviews.listReviewsForPaper(
        user.id,
        params.conferenceId,
        params.paperId,
        roles,
        query,
      );
      return { status: 200 as const, body: result };
    });
  }

  @TsRestHandler(reviewContract.releaseReviews)
  @RequireReviewCoordination()
  @RequireMembership()
  releaseReviews(@CurrentUser() user: AuthUser, @RoleGrants() roles: RoleKind[]) {
    return tsRestHandler(reviewContract.releaseReviews, async ({ params, body }) => {
      const result = await this.reviews.releaseReviews(
        user.id,
        params.conferenceId,
        params.paperId,
        params.cycleId,
        body,
        roles,
      );
      return { status: 200 as const, body: result };
    });
  }

  @TsRestHandler(reviewContract.getReviewForm)
  @RequireMembership()
  getReviewForm(@CurrentUser() user: AuthUser, @RoleGrants() roles: RoleKind[]) {
    return tsRestHandler(reviewContract.getReviewForm, async ({ params }) => {
      const form = await this.reviewForms.getCurrent(user.id, params.conferenceId, roles);
      return { status: 200 as const, body: form };
    });
  }

  @TsRestHandler(reviewContract.updateReviewForm)
  @RequireRole('ORGANIZER', 'ORG_ADMIN', 'PLATFORM_ADMIN')
  @RequireMfa()
  updateReviewForm(@CurrentUser() user: AuthUser, @RoleGrants() roles: RoleKind[]) {
    return tsRestHandler(reviewContract.updateReviewForm, async ({ params, body }) => {
      const form = await this.reviewForms.update(user.id, params.conferenceId, body, roles);
      return { status: 200 as const, body: form };
    });
  }

  @TsRestHandler(reviewContract.getRebuttal)
  @RequireMembership()
  getRebuttal(@CurrentUser() user: AuthUser, @RoleGrants() roles: RoleKind[]) {
    return tsRestHandler(reviewContract.getRebuttal, async ({ params, query }) => {
      const rebuttal = await this.rebuttals.getRebuttal(
        user.id,
        params.conferenceId,
        params.paperId,
        roles,
        query.roundId,
      );
      if (!rebuttal) {
        throw new NotFoundException('Rebuttal not found');
      }
      return { status: 200 as const, body: rebuttal };
    });
  }

  @TsRestHandler(reviewContract.submitRebuttal)
  @RequireMembership()
  submitRebuttal(@CurrentUser() user: AuthUser, @RoleGrants() roles: RoleKind[]) {
    return tsRestHandler(reviewContract.submitRebuttal, async ({ params, body }) => {
      const result = await this.rebuttals.submitRebuttal(
        user.id,
        params.conferenceId,
        params.paperId,
        body,
        roles,
      );
      return { status: 200 as const, body: result };
    });
  }

  @TsRestHandler(reviewContract.listDecisions)
  @RequireReviewCoordination()
  @RequireMembership()
  listDecisions(@CurrentUser() user: AuthUser, @RoleGrants() roles: RoleKind[]) {
    return tsRestHandler(reviewContract.listDecisions, async ({ params, query }) => {
      const result = await this.decisions.listDecisions(user.id, params.conferenceId, roles, query);
      return { status: 200 as const, body: result };
    });
  }

  @TsRestHandler(reviewContract.makeDecision)
  @RequireReviewCoordination()
  @RequireMembership()
  makeDecision(@CurrentUser() user: AuthUser, @RoleGrants() roles: RoleKind[]) {
    return tsRestHandler(reviewContract.makeDecision, async ({ params, body }) => {
      const result = await this.decisions.makeDecision(
        user.id,
        params.conferenceId,
        params.paperId,
        body,
        roles,
      );
      return { status: 201 as const, body: result };
    });
  }

  @TsRestHandler(reviewContract.updateDecisionRationale)
  @RequireReviewCoordination()
  @RequireMembership()
  updateDecisionRationale(@CurrentUser() user: AuthUser, @RoleGrants() roles: RoleKind[]) {
    return tsRestHandler(reviewContract.updateDecisionRationale, async ({ params, body }) => {
      const decision = await this.decisions.updateRationale(
        user.id,
        params.conferenceId,
        params.decisionId,
        body,
        roles,
      );
      return { status: 200 as const, body: decision };
    });
  }

  @TsRestHandler(reviewContract.bulkDecide)
  @RequireReviewCoordination()
  @RequireMembership()
  bulkDecide(@CurrentUser() user: AuthUser, @RoleGrants() roles: RoleKind[]) {
    return tsRestHandler(reviewContract.bulkDecide, async ({ params, body }) => {
      const result = await this.decisions.bulkDecide(
        user.id,
        params.conferenceId,
        params.roundId,
        body,
        roles,
      );
      return { status: 201 as const, body: result };
    });
  }

  @TsRestHandler(reviewContract.bulkDecideCurrent)
  @RequireReviewCoordination()
  @RequireMembership()
  bulkDecideCurrent(@CurrentUser() user: AuthUser, @RoleGrants() roles: RoleKind[]) {
    return tsRestHandler(reviewContract.bulkDecideCurrent, async ({ params, body }) => {
      const result = await this.decisions.bulkDecide(
        user.id,
        params.conferenceId,
        undefined,
        body,
        roles,
      );
      return { status: 201 as const, body: result };
    });
  }

  @TsRestHandler(reviewContract.notifyDecisions)
  @RequireReviewCoordination()
  @RequireMembership()
  notifyDecisions(@CurrentUser() user: AuthUser, @RoleGrants() roles: RoleKind[]) {
    return tsRestHandler(reviewContract.notifyDecisions, async ({ params, body }) => {
      const result = await this.decisions.notifyDecisions(
        user.id,
        params.conferenceId,
        params.roundId,
        body,
        roles,
      );
      return { status: 200 as const, body: result };
    });
  }

  @TsRestHandler(reviewContract.getPaperDecision)
  @RequireMembership()
  getPaperDecision(@CurrentUser() user: AuthUser, @RoleGrants() roles: RoleKind[]) {
    return tsRestHandler(reviewContract.getPaperDecision, async ({ params, query }) => {
      const decision = await this.decisions.getPaperDecision(
        user.id,
        params.conferenceId,
        params.paperId,
        roles,
        query.roundId,
      );
      return { status: 200 as const, body: decision };
    });
  }
}

@Controller()
@UseGuards(AuthGuard)
export class ReviewInvitationController {
  constructor(private readonly invitations: InvitationsService) {}

  @TsRestHandler(reviewContract.acceptInvitation)
  acceptInvitation(@CurrentUser() user: AuthUser) {
    return tsRestHandler(reviewContract.acceptInvitation, async ({ body }) => {
      const result = await this.invitations.accept(user.id, body.token);
      return { status: 200 as const, body: result };
    });
  }

  @TsRestHandler(reviewContract.acceptPendingInvitations)
  acceptPendingInvitations(@CurrentUser() user: AuthUser) {
    return tsRestHandler(reviewContract.acceptPendingInvitations, async () => {
      const result = await this.invitations.acceptPendingForUser(user.id);
      return { status: 200 as const, body: result };
    });
  }

  @TsRestHandler(reviewContract.acceptInvitationFromLink)
  acceptInvitationFromLink(@CurrentUser() user: AuthUser) {
    return tsRestHandler(reviewContract.acceptInvitationFromLink, async ({ body }) => {
      const result = await this.invitations.acceptFromLink(user.id, body.token);
      return { status: 200 as const, body: result };
    });
  }

  @TsRestHandler(reviewContract.listMyPendingInvitations)
  listMyPendingInvitations(@CurrentUser() user: AuthUser) {
    return tsRestHandler(reviewContract.listMyPendingInvitations, async () => {
      const result = await this.invitations.listPendingForUser(user.id);
      return { status: 200 as const, body: result };
    });
  }

  @TsRestHandler(reviewContract.acceptMyInvitation)
  acceptMyInvitation(@CurrentUser() user: AuthUser) {
    return tsRestHandler(reviewContract.acceptMyInvitation, async ({ params }) => {
      const result = await this.invitations.answerOwn(user.id, params.invitationId, 'accept');
      return { status: 200 as const, body: result };
    });
  }

  @TsRestHandler(reviewContract.declineMyInvitation)
  declineMyInvitation(@CurrentUser() user: AuthUser) {
    return tsRestHandler(reviewContract.declineMyInvitation, async ({ params }) => {
      const result = await this.invitations.answerOwn(user.id, params.invitationId, 'decline');
      return { status: 200 as const, body: result };
    });
  }

  @TsRestHandler(reviewContract.declineInvitation)
  declineInvitation(@CurrentUser() user: AuthUser) {
    return tsRestHandler(reviewContract.declineInvitation, async ({ body }) => {
      const result = await this.invitations.decline(user.id, body.token);
      return { status: 200 as const, body: result };
    });
  }
}
