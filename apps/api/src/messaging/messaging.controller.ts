import { Controller, UseGuards } from '@nestjs/common';
import { TsRestHandler, tsRestHandler } from '@ts-rest/nest';
import { messagingContract } from '@openconferences/contracts';
import type { RoleKind } from '@openconferences/db';
import { AuthGuard } from '../common/guards/auth.guard';
import { MembershipGuard } from '../common/guards/membership.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequireRole } from '../common/decorators/require-role.decorator';
import { RoleGrants } from '../common/decorators/role-grants.decorator';
import type { AuthUser } from '../auth/auth.types';
import { ConferenceService } from '../tenancy/conference.service';
import { NotificationService } from './notification.service';
import { TemplateService } from './template.service';
import { InboxService } from './inbox.service';
import { MessagesService } from './messages.service';
import { RequireMembership } from '../common/decorators/require-membership.decorator';

@Controller()
@UseGuards(AuthGuard, MembershipGuard)
export class MessagingController {
  constructor(
    private readonly conferences: ConferenceService,
    private readonly notifications: NotificationService,
    private readonly templates: TemplateService,
    private readonly inbox: InboxService,
    private readonly messages: MessagesService,
  ) {}

  @TsRestHandler(messagingContract.listInbox)
  @RequireMembership()
  listInbox(@CurrentUser() user: AuthUser, @RoleGrants() roles: RoleKind[]) {
    return tsRestHandler(messagingContract.listInbox, async ({ params, query }) => {
      const conference = await this.conferences.loadConference(user.id, params.id, roles);
      return {
        status: 200 as const,
        body: await this.inbox.list(
          { userId: user.id, conferenceId: params.id, organizationId: conference.organizationId },
          query.kind,
          query.cursor,
          roles,
          query.unread === 'true',
          query,
        ),
      };
    });
  }

  @TsRestHandler(messagingContract.readInbox)
  @RequireMembership()
  readInbox(@CurrentUser() user: AuthUser, @RoleGrants() roles: RoleKind[]) {
    return tsRestHandler(messagingContract.readInbox, async ({ params, body }) => {
      const conference = await this.conferences.loadConference(user.id, params.id, roles);
      return {
        status: 200 as const,
        body: await this.inbox.acknowledge(
          { userId: user.id, conferenceId: params.id, organizationId: conference.organizationId },
          body,
          roles,
        ),
      };
    });
  }

  @TsRestHandler(messagingContract.countConferenceUpdates)
  @RequireMembership()
  countConferenceUpdates(@CurrentUser() user: AuthUser, @RoleGrants() roles: RoleKind[]) {
    return tsRestHandler(messagingContract.countConferenceUpdates, async ({ params }) => {
      const conference = await this.conferences.loadConference(user.id, params.id, roles);
      return {
        status: 200 as const,
        body: await this.inbox.countConferenceUpdates(
          { userId: user.id, conferenceId: params.id, organizationId: conference.organizationId },
          roles,
        ),
      };
    });
  }

  @TsRestHandler(messagingContract.readAllConferenceUpdates)
  @RequireMembership()
  readAllConferenceUpdates(@CurrentUser() user: AuthUser, @RoleGrants() roles: RoleKind[]) {
    return tsRestHandler(messagingContract.readAllConferenceUpdates, async ({ params, body }) => {
      const conference = await this.conferences.loadConference(user.id, params.id, roles);
      return {
        status: 200 as const,
        body: await this.inbox.readAllConferenceUpdates(
          { userId: user.id, conferenceId: params.id, organizationId: conference.organizationId },
          body.before,
          roles,
          body,
        ),
      };
    });
  }

  @TsRestHandler(messagingContract.listNotificationLogs)
  // A chair messages authors and reviewers, so sees the email log too (decision D22).
  @RequireRole('CHAIR', 'ORGANIZER', 'ORG_ADMIN', 'PLATFORM_ADMIN')
  listNotificationLogs(@CurrentUser() user: AuthUser, @RoleGrants() roles: RoleKind[]) {
    return tsRestHandler(messagingContract.listNotificationLogs, async ({ params, query }) => {
      await this.conferences.loadConference(user.id, params.id, roles);
      const result = await this.notifications.listLogs(params.id, query);
      return { status: 200 as const, body: result };
    });
  }

  @TsRestHandler(messagingContract.resendNotification)
  // A chair messages authors and reviewers, so sees the email log too (decision D22).
  @RequireRole('CHAIR', 'ORGANIZER', 'ORG_ADMIN', 'PLATFORM_ADMIN')
  resendNotification(@CurrentUser() user: AuthUser, @RoleGrants() roles: RoleKind[]) {
    return tsRestHandler(messagingContract.resendNotification, async ({ params }) => {
      await this.conferences.loadConference(user.id, params.id, roles);
      const result = await this.notifications.resend(params.id, params.logId);
      return { status: 200 as const, body: result };
    });
  }

  @TsRestHandler(messagingContract.listMessageRecipients)
  // A chair may write to authors and reviewers (decision D22).
  @RequireRole('CHAIR', 'ORGANIZER', 'ORG_ADMIN', 'PLATFORM_ADMIN')
  listMessageRecipients(@CurrentUser() user: AuthUser, @RoleGrants() roles: RoleKind[]) {
    return tsRestHandler(messagingContract.listMessageRecipients, async ({ params, query }) => {
      await this.conferences.loadConference(user.id, params.id, roles);
      return {
        status: 200 as const,
        body: {
          audience: query.audience,
          data: await this.messages.recipients(params.id, query.audience),
        },
      };
    });
  }

  @TsRestHandler(messagingContract.sendMessage)
  // A chair may write to authors and reviewers (decision D22).
  @RequireRole('CHAIR', 'ORGANIZER', 'ORG_ADMIN', 'PLATFORM_ADMIN')
  sendMessage(@CurrentUser() user: AuthUser, @RoleGrants() roles: RoleKind[]) {
    return tsRestHandler(messagingContract.sendMessage, async ({ params, body }) => {
      const conference = await this.conferences.loadConference(user.id, params.id, roles);
      return {
        status: 200 as const,
        body: await this.messages.send(
          { userId: user.id, name: user.name },
          { id: conference.id, organizationId: conference.organizationId, name: conference.name },
          body,
        ),
      };
    });
  }

  @TsRestHandler(messagingContract.listNotificationTemplates)
  @RequireRole('ORGANIZER', 'ORG_ADMIN', 'PLATFORM_ADMIN')
  listNotificationTemplates(@CurrentUser() user: AuthUser, @RoleGrants() roles: RoleKind[]) {
    return tsRestHandler(messagingContract.listNotificationTemplates, async ({ params, query }) => {
      const conference = await this.conferences.loadConference(user.id, params.id, roles);
      const result = await this.templates.listForOrganization(conference.organizationId, query);
      return { status: 200 as const, body: result };
    });
  }

  @TsRestHandler(messagingContract.getEmailWording)
  @RequireRole('ORGANIZER', 'ORG_ADMIN', 'PLATFORM_ADMIN')
  getEmailWording(@CurrentUser() user: AuthUser, @RoleGrants() roles: RoleKind[]) {
    return tsRestHandler(messagingContract.getEmailWording, async ({ params }) => {
      const conference = await this.conferences.loadConference(user.id, params.id, roles);
      return {
        status: 200 as const,
        body: await this.templates.getWording(conference.organizationId, params.key),
      };
    });
  }

  @TsRestHandler(messagingContract.previewEmailWording)
  @RequireRole('ORGANIZER', 'ORG_ADMIN', 'PLATFORM_ADMIN')
  previewEmailWording(@CurrentUser() user: AuthUser, @RoleGrants() roles: RoleKind[]) {
    return tsRestHandler(messagingContract.previewEmailWording, async ({ params, body }) => {
      await this.conferences.loadConference(user.id, params.id, roles);
      return { status: 200 as const, body: this.templates.previewWording(params.key, body) };
    });
  }

  @TsRestHandler(messagingContract.saveEmailWording)
  @RequireRole('ORGANIZER', 'ORG_ADMIN', 'PLATFORM_ADMIN')
  saveEmailWording(@CurrentUser() user: AuthUser, @RoleGrants() roles: RoleKind[]) {
    return tsRestHandler(messagingContract.saveEmailWording, async ({ params, body }) => {
      const conference = await this.conferences.loadConference(user.id, params.id, roles);
      return {
        status: 200 as const,
        body: await this.templates.saveWording(conference.organizationId, params.key, body),
      };
    });
  }

  @TsRestHandler(messagingContract.createNotificationTemplate)
  @RequireRole('ORGANIZER', 'ORG_ADMIN', 'PLATFORM_ADMIN')
  createNotificationTemplate(@CurrentUser() user: AuthUser, @RoleGrants() roles: RoleKind[]) {
    return tsRestHandler(messagingContract.createNotificationTemplate, async ({ params, body }) => {
      const conference = await this.conferences.loadConference(user.id, params.id, roles);
      const template = await this.templates.createTemplate(conference.organizationId, body);
      return { status: 201 as const, body: template };
    });
  }

  @TsRestHandler(messagingContract.updateNotificationTemplate)
  @RequireRole('ORGANIZER', 'ORG_ADMIN', 'PLATFORM_ADMIN')
  updateNotificationTemplate(@CurrentUser() user: AuthUser, @RoleGrants() roles: RoleKind[]) {
    return tsRestHandler(messagingContract.updateNotificationTemplate, async ({ params, body }) => {
      const conference = await this.conferences.loadConference(user.id, params.id, roles);
      const template = await this.templates.updateTemplate(
        conference.organizationId,
        params.templateId,
        body,
      );
      return { status: 200 as const, body: template };
    });
  }
}
