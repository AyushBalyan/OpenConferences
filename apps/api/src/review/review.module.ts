import { InvitationPublicController } from './invitation-public.controller';
import { ReviewCoordinationService } from './coordination.service';
import { ReviewerOverviewService } from './reviewer-overview.service';
import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { AuditModule } from '../audit/audit.module';
import { TenancyModule } from '../tenancy/tenancy.module';
import { BillingModule } from '../billing/billing.module';
import { AssignmentsService } from './assignments.service';
import { BidsService, CoiService } from './bids.service';
import { CoiCheckService } from './coi-check.service';
import { InvitationsService } from './invitations.service';
import { RebuttalsService } from './rebuttals.service';
import { ReviewFormService } from './review-form.service';
import { DecisionsService } from './decisions.service';
import { ReviewController, ReviewInvitationController } from './review.controller';
import { ReviewsService } from './reviews.service';
import { RoundsService } from './rounds.service';

import { MembersController } from './members.controller';
import { MembersService } from './members.service';

@Module({
  imports: [AuthModule, TenancyModule, AuditModule, BillingModule],
  controllers: [
    ReviewController,
    ReviewInvitationController,
    InvitationPublicController,
    MembersController,
  ],
  providers: [
    ReviewCoordinationService,
    ReviewerOverviewService,
    RoundsService,
    InvitationsService,
    MembersService,
    BidsService,
    CoiService,
    CoiCheckService,
    AssignmentsService,
    ReviewsService,
    RebuttalsService,
    ReviewFormService,
    DecisionsService,
  ],
  exports: [
    ReviewCoordinationService,
    RoundsService,
    AssignmentsService,
    CoiCheckService,
    ReviewsService,
    RebuttalsService,
    ReviewFormService,
    DecisionsService,
  ],
})
export class ReviewModule {}
