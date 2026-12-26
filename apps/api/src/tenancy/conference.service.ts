import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type {
  Conference,
  ConferenceRecord,
  ConferenceStatus,
  Prisma,
  RoleKind,
} from '@openconferences/db';
import { conferencePhasesSelect, generateId, withTenantContext } from '@openconferences/db';
import {
  DEFAULT_CONFERENCE_MODULES,
  CONFERENCE_PHASES,
  isModuleOn,
  applyConferenceModulesPatch,
  applyConferenceSettingsPatch,
  orderedPhases,
  registrationSetupProblems,
} from '@openconferences/schemas';
import type {
  ConferenceConfigurationDto,
  ConferencePhasesDto,
  SetConferencePhasesInput,
  CreateConferenceInput,
  UpdateConferenceConfigurationInput,
  UpdateConferenceInput,
  UpdateConferenceSettingsInput,
  ConferenceDto,
  ConferenceListDto,
  PublicSubmitLink,
  RoleKind as SchemaRoleKind,
} from '@openconferences/schemas';
import { assertScope } from '../common/scope/assert-scope';
import { rememberedConference } from '../common/request-context';
import { AuditService } from '../audit/audit.service';
import { conferenceRegistrationDeadline } from '../billing/fee-resolver';
import { LifecycleService } from './lifecycle.service';
import { mapConference, mapConferenceConfiguration, parseOptionalDate } from './tenancy.mapper';
import { maxRoleRank } from './role-hierarchy';
import { requireModule } from './conference-modules';

function toSchemaRoles(roles: RoleKind[]): SchemaRoleKind[] {
  return roles as SchemaRoleKind[];
}
import { effectiveRolesForConference, mergeRolesByConference } from './membership-roles';
import {
  paginateItems,
  prismaCursorArgs,
  resolveLimit,
  type CursorPaginationOptions,
} from '../common/pagination/cursor';

@Injectable()
export class ConferenceService {
  constructor(
    private readonly audit: AuditService,
    private readonly lifecycle: LifecycleService,
  ) {}

  async listForUser(
    userId: string,
    userRoles: RoleKind[],
    options: { limit?: number; cursor?: string; organizationId?: string },
  ): Promise<ConferenceListDto> {
    const limit = options.limit ?? 20;
    const globalRoles = userRoles.filter((role) => role === 'PLATFORM_ADMIN');

    const result = await withTenantContext(
      {
        userId,
        organizationId: options.organizationId,
      },
      async (tx) => {
        const memberships = await tx.membership.findMany({
          where: {
            userId,
            scope: 'CONFERENCE',
            ...(options.organizationId ? { organizationId: options.organizationId } : {}),
          },
          select: { conferenceId: true },
        });

        const conferenceIds = memberships
          .map((m) => m.conferenceId)
          .filter((id): id is string => id !== null);

        if (conferenceIds.length === 0 && !userRoles.includes('PLATFORM_ADMIN')) {
          return [];
        }

        const conferences = await tx.conference.findMany({
          where: {
            deletedAt: null,
            ...(userRoles.includes('PLATFORM_ADMIN') && conferenceIds.length === 0
              ? options.organizationId
                ? { organizationId: options.organizationId }
                : {}
              : { id: { in: conferenceIds } }),
          },
          orderBy: { createdAt: 'desc' },
          take: limit + 1,
          ...(options.cursor ? { cursor: { id: options.cursor }, skip: 1 } : {}),
        });

        if (conferences.length === 0) {
          return [] as Array<{ conference: Conference; myRoles: RoleKind[] }>;
        }

        const orgIds = [...new Set(conferences.map((conference) => conference.organizationId))];
        const scopedConferenceIds = conferences.map((conference) => conference.id);

        const roleMemberships = await tx.membership.findMany({
          where: {
            userId,
            OR: [
              { conferenceId: { in: scopedConferenceIds }, scope: 'CONFERENCE' },
              { organizationId: { in: orgIds }, scope: 'ORGANIZATION' },
            ],
          },
          include: { roles: true },
        });

        const { rolesByConferenceId, rolesByOrganizationId } =
          mergeRolesByConference(roleMemberships);

        return conferences.map((conference) => ({
          conference,
          myRoles: effectiveRolesForConference(
            conference.id,
            conference.organizationId,
            rolesByConferenceId,
            rolesByOrganizationId,
            globalRoles,
          ),
        }));
      },
    );

    const hasMore = result.length > limit;
    const page = hasMore ? result.slice(0, limit) : result;

    return {
      data: page.map(({ conference, myRoles }) =>
        mapConference(conference, toSchemaRoles(myRoles)),
      ),
      nextCursor: hasMore ? (page[page.length - 1]?.conference.id ?? null) : null,
    };
  }

  async getById(
    userId: string,
    conferenceId: string,
    userRoles: RoleKind[],
  ): Promise<ConferenceDto> {
    const conference = await this.loadConferenceRow(userId, conferenceId, userRoles);
    return mapConference(conference, toSchemaRoles(userRoles));
  }

  /**
   * The conference as other services use it: with its phases, and without the
   * old date columns, which only this service still reads and writes.
   */
  async loadConference(
    userId: string,
    conferenceId: string,
    userRoles: RoleKind[],
  ): Promise<ConferenceRecord> {
    return this.loadConferenceRow(userId, conferenceId, userRoles);
  }

  /** The whole row, old date columns included. For this service only. */
  private async loadConferenceRow(
    userId: string,
    conferenceId: string,
    _userRoles: RoleKind[],
  ): Promise<Conference & Pick<ConferenceRecord, 'phases'>> {
    // The permission guard has usually just read this row, phases included, under this same context.
    const remembered = rememberedConference(userId, conferenceId);
    if (remembered) return remembered;

    const conference = await withTenantContext(
      {
        userId,
        conferenceId,
      },
      async (tx) =>
        tx.conference.findFirst({
          where: { id: conferenceId, deletedAt: null },
          include: { phases: conferencePhasesSelect },
        }),
    );

    if (!conference) {
      throw new NotFoundException('Conference not found');
    }

    return conference;
  }

  async create(actorUserId: string, input: CreateConferenceInput, userRoles: RoleKind[]) {
    if (maxRoleRank(userRoles) < maxRoleRank(['ORG_ADMIN'])) {
      throw new ForbiddenException('Insufficient permissions to create conferences');
    }

    // The role check above looks at every organisation the person is in. A
    // conference is created only by an admin of the organisation it goes into,
    // or by a platform admin.
    if (!userRoles.includes('PLATFORM_ADMIN')) {
      const adminHere = await withTenantContext(
        { userId: actorUserId, organizationId: input.organizationId },
        async (tx) =>
          tx.membership.findFirst({
            where: {
              userId: actorUserId,
              organizationId: input.organizationId,
              scope: 'ORGANIZATION',
              roles: { some: { role: 'ORG_ADMIN' } },
            },
            select: { id: true },
          }),
      );
      if (!adminHere) {
        throw new ForbiddenException(
          'Only an admin of this organisation can create its conferences',
        );
      }
    }

    const orgExists = await withTenantContext(
      { userId: actorUserId, organizationId: input.organizationId },
      async (tx) =>
        tx.organization.findFirst({
          where: { id: input.organizationId, deletedAt: null },
        }),
    );

    if (!orgExists) {
      throw new NotFoundException('Organization not found');
    }

    try {
      const conference = await withTenantContext(
        { userId: actorUserId, organizationId: input.organizationId },
        async (tx) => {
          const created = await tx.conference.create({
            data: {
              id: generateId(),
              organizationId: input.organizationId,
              slug: input.slug,
              name: input.name,
              authorJoinToken: generateId(),
              blindingMode: input.blindingMode ?? 'DOUBLE',
              // A new conference starts from the registry defaults. The column
              // default holds the older behaviour, for rows created any other way.
              settings: {},
              modules: DEFAULT_CONFERENCE_MODULES,
            },
          });

          await tx.track.create({
            data: {
              id: generateId(),
              conferenceId: created.id,
              organizationId: input.organizationId,
              slug: 'main',
              name: 'Main Track',
            },
          });

          return created;
        },
      );

      await withTenantContext(
        { userId: actorUserId, organizationId: input.organizationId },
        async (tx) =>
          tx.membership.create({
            data: {
              id: generateId(),
              userId: actorUserId,
              organizationId: input.organizationId,
              conferenceId: conference.id,
              scope: 'CONFERENCE',
              roles: {
                create: {
                  id: generateId(),
                  role: 'ORGANIZER',
                },
              },
            },
          }),
      );

      await this.audit.log({
        actorUserId,
        organizationId: input.organizationId,
        conferenceId: conference.id,
        action: 'conference.created',
        entity: 'conference',
        entityId: conference.id,
        diff: { slug: conference.slug, name: conference.name },
      });

      return mapConference(conference, ['ORGANIZER']);
    } catch (error) {
      if (error instanceof Error && error.message.includes('Unique constraint')) {
        throw new ConflictException('Conference slug already exists in this organization');
      }
      throw error;
    }
  }

  async updateMetadata(
    actorUserId: string,
    conferenceId: string,
    data: UpdateConferenceInput,
    userRoles: RoleKind[],
  ) {
    if (maxRoleRank(userRoles) < maxRoleRank(['ORGANIZER'])) {
      throw new ForbiddenException('Insufficient permissions');
    }

    const conference = await this.loadConferenceRow(actorUserId, conferenceId, userRoles);

    try {
      const updated = await withTenantContext(
        {
          userId: actorUserId,
          organizationId: conference.organizationId,
          conferenceId,
        },
        async (tx) =>
          tx.conference.update({
            where: { id: conferenceId },
            data: {
              ...(data.name !== undefined ? { name: data.name } : {}),
              ...(data.slug !== undefined ? { slug: data.slug } : {}),
              ...(data.contactEmail !== undefined ? { contactEmail: data.contactEmail } : {}),
              ...(data.websiteUrl !== undefined ? { websiteUrl: data.websiteUrl } : {}),
              ...(data.timeZone !== undefined ? { timeZone: data.timeZone } : {}),
              ...(data.locale !== undefined ? { locale: data.locale } : {}),
              ...(data.invoicePrefix !== undefined ? { invoicePrefix: data.invoicePrefix } : {}),
              version: { increment: 1 },
            },
          }),
      );

      await this.audit.log({
        actorUserId,
        organizationId: conference.organizationId,
        conferenceId,
        action: 'conference.updated',
        entity: 'conference',
        entityId: conferenceId,
        diff: data,
      });

      return mapConference(updated, toSchemaRoles(userRoles));
    } catch (error) {
      if (error instanceof Error && error.message.includes('Unique constraint')) {
        throw new ConflictException('Conference slug already exists');
      }
      throw error;
    }
  }

  /** Every setting of the conference, with defaults filled in. */
  async getConfiguration(
    userId: string,
    conferenceId: string,
    userRoles: RoleKind[],
  ): Promise<ConferenceConfigurationDto> {
    if (maxRoleRank(userRoles) < maxRoleRank(['CHAIR'])) {
      throw new ForbiddenException('Insufficient permissions');
    }
    const conference = await this.loadConferenceRow(userId, conferenceId, userRoles);
    return mapConferenceConfiguration(conference);
  }

  /**
   * Changes settings key by key. A key that is not sent keeps its value, and a
   * key sent as null goes back to its default. The caller must send the
   * version it read, so two people cannot overwrite each other, and every
   * change is written to the audit log.
   */
  async updateConfiguration(
    actorUserId: string,
    conferenceId: string,
    input: UpdateConferenceConfigurationInput,
    userRoles: RoleKind[],
  ): Promise<ConferenceConfigurationDto> {
    if (maxRoleRank(userRoles) < maxRoleRank(['ORGANIZER'])) {
      throw new ForbiddenException('Insufficient permissions');
    }

    const conference = await this.loadConferenceRow(actorUserId, conferenceId, userRoles);
    const stale = 'These settings were changed by someone else. Reload them and try again.';
    if (conference.version !== input.version) throw new ConflictException(stale);

    const { stored, changes } = applyConferenceSettingsPatch(
      conference.settings,
      input.settings ?? {},
    );
    const switched = applyConferenceModulesPatch(conference.modules, input.modules ?? {});
    if (switched.problems.length > 0) {
      throw new UnprocessableEntityException(switched.problems.join('. '));
    }
    // Registration can only be switched on once it could actually take a payment.
    if (switched.changes.some((change) => change.key === 'registration' && change.on)) {
      const missing = registrationSetupProblems({
        feeSchedule: conference.feeSchedule,
        deadline:
          (conference.feeSchedule as { registrationDeadlineAt?: string } | null)
            ?.registrationDeadlineAt ?? conference.registrationDueAt,
      });
      if (missing.length > 0) {
        throw new UnprocessableEntityException(
          `Registration cannot be switched on yet. ${missing.join('. ')}.`,
        );
      }
    }

    const updated = await withTenantContext(
      { userId: actorUserId, organizationId: conference.organizationId, conferenceId },
      async (tx) => {
        // The version is part of the condition, so a save that raced this one loses.
        const { count } = await tx.conference.updateMany({
          where: { id: conferenceId, version: input.version },
          data: {
            settings: stored as Prisma.InputJsonObject,
            modules: switched.modules,
            version: { increment: 1 },
          },
        });
        if (count === 0) return null;
        return tx.conference.findUniqueOrThrow({ where: { id: conferenceId } });
      },
    );
    if (!updated) throw new ConflictException(stale);

    await this.audit.log({
      actorUserId,
      organizationId: conference.organizationId,
      conferenceId,
      action: 'conference.configuration_updated',
      entity: 'conference',
      entityId: conferenceId,
      diff: { changes, modules: switched.changes } as unknown as Prisma.InputJsonObject,
    });

    return mapConferenceConfiguration(updated);
  }

  /** The dated phases of a conference, for anyone who belongs to it. */
  async getPhases(
    userId: string,
    conferenceId: string,
    userRoles: RoleKind[],
  ): Promise<ConferencePhasesDto> {
    const conference = await this.loadConferenceRow(userId, conferenceId, userRoles);
    const rows = await withTenantContext(
      { userId, organizationId: conference.organizationId, conferenceId },
      (tx) => tx.conferencePhase.findMany({ where: { conferenceId } }),
    );
    return { version: conference.version, phases: orderedPhases(rows) };
  }

  /**
   * Changes the dates of the phases that are sent and leaves the rest alone.
   *
   * Until cutover the dates are still kept in the older columns and in the fee
   * schedule, and the database rebuilds the phase rows from those. So this
   * writes the older places, in one statement, and reads the rows back. The
   * registration deadline is written to both of its old homes, which is what
   * stops them drifting apart.
   */
  async setPhases(
    actorUserId: string,
    conferenceId: string,
    input: SetConferencePhasesInput,
    userRoles: RoleKind[],
  ): Promise<ConferencePhasesDto> {
    if (maxRoleRank(userRoles) < maxRoleRank(['ORGANIZER'])) {
      throw new ForbiddenException('Insufficient permissions');
    }

    const conference = await this.loadConferenceRow(actorUserId, conferenceId, userRoles);
    const stale = 'These dates were changed by someone else. Reload them and try again.';
    if (conference.version !== input.version) throw new ConflictException(stale);

    const context = {
      userId: actorUserId,
      organizationId: conference.organizationId,
      conferenceId,
    };
    const before = orderedPhases(
      await withTenantContext(context, (tx) =>
        tx.conferencePhase.findMany({ where: { conferenceId } }),
      ),
    );
    const current = new Map(before.map((row) => [row.kind, row]));

    const data: Prisma.ConferenceUpdateManyMutationInput = {};
    const feeSchedule: Record<string, unknown> =
      conference.feeSchedule && typeof conference.feeSchedule === 'object'
        ? { ...(conference.feeSchedule as Record<string, unknown>) }
        : {};
    let feeScheduleChanged = false;

    for (const change of input.phases) {
      const definition = CONFERENCE_PHASES[change.kind];
      if (definition.module) requireModule(conference, definition.module);

      const existing = current.get(change.kind);
      const opensAt = change.opensAt === undefined ? (existing?.opensAt ?? null) : change.opensAt;
      const closesAt =
        change.closesAt === undefined ? (existing?.closesAt ?? null) : change.closesAt;

      if (opensAt && !definition.hasOpening) {
        throw new UnprocessableEntityException(`${definition.label} has no opening date`);
      }
      if (opensAt && closesAt && new Date(opensAt) >= new Date(closesAt)) {
        throw new UnprocessableEntityException(`${definition.label} must open before it closes`);
      }

      const opens = opensAt ? new Date(opensAt) : null;
      const closes = closesAt ? new Date(closesAt) : null;
      switch (change.kind) {
        case 'SUBMISSION':
          data.cfpOpensAt = opens;
          data.cfpClosesAt = closes;
          break;
        case 'BIDDING':
          data.biddingOpensAt = opens;
          data.biddingClosesAt = closes;
          break;
        case 'REVIEW':
          data.reviewDueAt = closes;
          break;
        case 'AUTHOR_RESPONSE':
          data.rebuttalDueAt = closes;
          break;
        case 'DECISION':
          data.decisionDueAt = closes;
          break;
        case 'FINAL_VERSION':
          data.cameraReadyDueAt = closes;
          break;
        case 'EARLY_PRICE':
          feeSchedule.earlyBirdEndsAt = closes ? closes.toISOString() : null;
          feeScheduleChanged = true;
          break;
        case 'REGISTRATION':
          data.registrationDueAt = closes;
          feeSchedule.registrationDeadlineAt = closes ? closes.toISOString() : null;
          feeScheduleChanged = true;
          break;
      }
    }
    if (feeScheduleChanged) data.feeSchedule = feeSchedule as Prisma.InputJsonObject;

    let synced = 0;
    const after = await withTenantContext(context, async (tx) => {
      // The version is part of the condition, so a save that raced this one loses.
      const { count } = await tx.conference.updateMany({
        where: { id: conferenceId, version: input.version },
        data: { ...data, version: { increment: 1 } },
      });
      if (count === 0) return null;
      if (data.registrationDueAt !== undefined) {
        const updated = await tx.conference.findUniqueOrThrow({ where: { id: conferenceId } });
        synced = await this.syncOpenRegistrationDeadlines(tx, conference, updated);
      }
      return orderedPhases(await tx.conferencePhase.findMany({ where: { conferenceId } }));
    });
    if (!after) throw new ConflictException(stale);
    if (synced)
      await this.audit.log({
        actorUserId,
        organizationId: conference.organizationId,
        conferenceId,
        action: 'registration.deadlines_synced',
        entity: 'conference',
        entityId: conferenceId,
        diff: { registrations: synced, deadlineAt: data.registrationDueAt },
      });

    await this.audit.log({
      actorUserId,
      organizationId: conference.organizationId,
      conferenceId,
      action: 'conference.phases_updated',
      entity: 'conference',
      entityId: conferenceId,
      diff: { before, after } as unknown as Prisma.InputJsonObject,
    });

    return { version: conference.version + 1, phases: after };
  }

  async updateSettings(
    actorUserId: string,
    conferenceId: string,
    input: UpdateConferenceSettingsInput,
    userRoles: RoleKind[],
  ) {
    if (maxRoleRank(userRoles) < maxRoleRank(['ORGANIZER'])) {
      throw new ForbiddenException('Insufficient permissions');
    }

    const conference = await this.loadConferenceRow(actorUserId, conferenceId, userRoles);

    const opens =
      input.cfpOpensAt === undefined ? conference.cfpOpensAt : parseOptionalDate(input.cfpOpensAt);
    const closes =
      input.cfpClosesAt === undefined
        ? conference.cfpClosesAt
        : parseOptionalDate(input.cfpClosesAt);
    if (opens && closes && opens >= closes)
      throw new ConflictException('CFP opens must be before CFP closes');

    let syncedRegistrations = 0;
    const updated = await withTenantContext(
      {
        userId: actorUserId,
        organizationId: conference.organizationId,
        conferenceId,
      },
      async (tx) => {
        const next = await tx.conference.update({
          where: { id: conferenceId },
          data: {
            ...(input.invitationLifetimeDays !== undefined
              ? { invitationLifetimeDays: input.invitationLifetimeDays }
              : {}),
            ...(input.blindingMode !== undefined ? { blindingMode: input.blindingMode } : {}),
            // Only the minimum number of reviews is still read from here. The
            // rest of the old review configuration is replaced by the review form.
            ...(input.reviewConfig !== undefined
              ? { reviewConfig: { minimumReviews: input.reviewConfig.minimumReviews } }
              : {}),
            ...(input.feeSchedule !== undefined ? { feeSchedule: input.feeSchedule } : {}),
            ...(input.cfpOpensAt !== undefined
              ? { cfpOpensAt: parseOptionalDate(input.cfpOpensAt) }
              : {}),
            ...(input.cfpClosesAt !== undefined
              ? { cfpClosesAt: parseOptionalDate(input.cfpClosesAt) }
              : {}),
            ...(input.biddingOpensAt !== undefined
              ? { biddingOpensAt: parseOptionalDate(input.biddingOpensAt) }
              : {}),
            ...(input.biddingClosesAt !== undefined
              ? { biddingClosesAt: parseOptionalDate(input.biddingClosesAt) }
              : {}),
            ...(input.reviewDueAt !== undefined
              ? { reviewDueAt: parseOptionalDate(input.reviewDueAt) }
              : {}),
            ...(input.rebuttalDueAt !== undefined
              ? { rebuttalDueAt: parseOptionalDate(input.rebuttalDueAt) }
              : {}),
            ...(input.decisionDueAt !== undefined
              ? { decisionDueAt: parseOptionalDate(input.decisionDueAt) }
              : {}),
            ...(input.cameraReadyDueAt !== undefined
              ? { cameraReadyDueAt: parseOptionalDate(input.cameraReadyDueAt) }
              : {}),
            ...(input.registrationDueAt !== undefined
              ? { registrationDueAt: parseOptionalDate(input.registrationDueAt) }
              : {}),
            version: { increment: 1 },
          },
        });
        if (input.registrationDueAt !== undefined || input.feeSchedule !== undefined) {
          syncedRegistrations = await this.syncOpenRegistrationDeadlines(tx, conference, next);
        }
        return next;
      },
    );

    if (syncedRegistrations > 0) {
      await this.audit.log({
        actorUserId,
        organizationId: conference.organizationId,
        conferenceId,
        action: 'registration.deadlines_synced',
        entity: 'conference',
        entityId: conferenceId,
        diff: {
          deadlineAt: conferenceRegistrationDeadline(
            updated.feeSchedule,
            updated.registrationDueAt,
          )?.toISOString(),
          registrations: syncedRegistrations,
        },
      });
    }

    const derivedStatus = this.lifecycle.deriveStatus(updated);
    if (derivedStatus !== updated.status) {
      const transitioned = await this.lifecycle.transition(
        actorUserId,
        conferenceId,
        derivedStatus,
        userRoles,
        updated.version + 1,
      );
      return mapConference(transitioned, toSchemaRoles(userRoles));
    }

    await this.audit.log({
      actorUserId,
      organizationId: conference.organizationId,
      conferenceId,
      action: 'conference.settings_updated',
      entity: 'conference',
      entityId: conferenceId,
      diff: input,
    });

    return mapConference(updated, toSchemaRoles(userRoles));
  }

  /**
   * Registrations copy the conference deadline when they open, so a later change
   * to it has to be carried onto the ones still waiting for payment. Rows on the
   * old default move to the new one; rows earlier than the new default (including
   * ones opened under an even older default) are brought up to it. A per-paper
   * extension later than the new default is left alone.
   */
  private async syncOpenRegistrationDeadlines(
    tx: Prisma.TransactionClient,
    before: Conference,
    after: Conference,
  ): Promise<number> {
    const next = conferenceRegistrationDeadline(after.feeSchedule, after.registrationDueAt);
    if (!next) return 0;
    const previous = conferenceRegistrationDeadline(before.feeSchedule, before.registrationDueAt);
    const { count } = await tx.registration.updateMany({
      where: {
        conferenceId: after.id,
        status: { in: ['PENDING', 'ADDITIONAL_PAYMENT_REQUIRED'] },
        deadlineAt: { not: next },
        OR: [{ deadlineAt: { lt: next } }, ...(previous ? [{ deadlineAt: previous }] : [])],
      },
      data: { deadlineAt: next, overdueAt: null, version: { increment: 1 } },
    });
    return count;
  }

  async transitionStatus(
    actorUserId: string,
    conferenceId: string,
    status: ConferenceStatus,
    userRoles: RoleKind[],
  ) {
    const conference = await this.lifecycle.transition(
      actorUserId,
      conferenceId,
      status,
      userRoles,
    );
    return mapConference(conference, toSchemaRoles(userRoles));
  }

  async listTracks(
    userId: string,
    conferenceId: string,
    userRoles: RoleKind[],
    options: CursorPaginationOptions = {},
  ) {
    const conference = await this.loadConferenceRow(userId, conferenceId, userRoles);
    const limit = resolveLimit(options.limit);

    const tracks = await withTenantContext(
      {
        userId,
        organizationId: conference.organizationId,
        conferenceId,
      },
      async (tx) =>
        tx.track.findMany({
          where: { conferenceId, deletedAt: null },
          orderBy: { name: 'asc' },
          ...prismaCursorArgs(options, limit),
        }),
    );

    const page = paginateItems(tracks, limit, (track) => track.id);
    return { data: page.data, nextCursor: page.nextCursor };
  }

  async listAuditLogs(
    userId: string,
    conferenceId: string,
    userRoles: RoleKind[],
    options: CursorPaginationOptions = {},
  ) {
    const conference = await this.loadConferenceRow(userId, conferenceId, userRoles);
    const limit = resolveLimit(options.limit, 50);

    const logs = await withTenantContext(
      {
        userId,
        organizationId: conference.organizationId,
        conferenceId,
      },
      async (tx) =>
        tx.auditLog.findMany({
          where: { conferenceId },
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          ...prismaCursorArgs(options, limit),
        }),
    );

    const page = paginateItems(logs, limit, (log) => log.id);
    return {
      data: page.data.map((log) => ({
        id: log.id,
        actorUserId: log.actorUserId,
        organizationId: log.organizationId,
        conferenceId: log.conferenceId,
        action: log.action,
        entity: log.entity,
        entityId: log.entityId,
        diff: (log.diff as Record<string, unknown> | null) ?? null,
        createdAt: log.createdAt.toISOString(),
      })),
      nextCursor: page.nextCursor,
    };
  }

  async createTrack(
    actorUserId: string,
    conferenceId: string,
    input: { slug: string; name: string; description?: string },
    userRoles: RoleKind[],
  ) {
    if (maxRoleRank(userRoles) < maxRoleRank(['ORGANIZER'])) {
      throw new ForbiddenException('Insufficient permissions');
    }

    const conference = await this.loadConferenceRow(actorUserId, conferenceId, userRoles);

    // Every conference has one track. More than one needs the module.
    if (!isModuleOn(conference.modules, 'multipleTracks')) {
      const existing = await withTenantContext(
        { userId: actorUserId, organizationId: conference.organizationId, conferenceId },
        (tx) => tx.track.count({ where: { conferenceId, deletedAt: null } }),
      );
      if (existing >= 1) requireModule(conference, 'multipleTracks');
    }

    try {
      const track = await withTenantContext(
        {
          userId: actorUserId,
          organizationId: conference.organizationId,
          conferenceId,
        },
        async (tx) =>
          tx.track.create({
            data: {
              id: generateId(),
              conferenceId,
              organizationId: conference.organizationId,
              slug: input.slug,
              name: input.name,
              description: input.description ?? null,
            },
          }),
      );

      assertScope(track, { conferenceId });

      await this.audit.log({
        actorUserId,
        organizationId: conference.organizationId,
        conferenceId,
        action: 'track.created',
        entity: 'track',
        entityId: track.id,
        diff: { slug: track.slug, name: track.name },
      });

      return track;
    } catch (error) {
      if (error instanceof Error && error.message.includes('Unique constraint')) {
        throw new ConflictException('Track slug already exists');
      }
      throw error;
    }
  }

  async updateTrack(
    actorUserId: string,
    conferenceId: string,
    trackId: string,
    input: { name?: string; description?: string | null },
    userRoles: RoleKind[],
  ) {
    if (maxRoleRank(userRoles) < maxRoleRank(['ORGANIZER'])) {
      throw new ForbiddenException('Insufficient permissions');
    }

    const conference = await this.loadConferenceRow(actorUserId, conferenceId, userRoles);

    const track = await withTenantContext(
      {
        userId: actorUserId,
        organizationId: conference.organizationId,
        conferenceId,
      },
      async (tx) =>
        tx.track.findFirst({
          where: { id: trackId, conferenceId, deletedAt: null },
        }),
    );

    if (!track) {
      throw new NotFoundException('Track not found');
    }

    assertScope(track, { conferenceId });

    const updated = await withTenantContext(
      {
        userId: actorUserId,
        organizationId: conference.organizationId,
        conferenceId,
      },
      async (tx) =>
        tx.track.update({
          where: { id: trackId },
          data: {
            ...(input.name !== undefined ? { name: input.name } : {}),
            ...(input.description !== undefined ? { description: input.description } : {}),
          },
        }),
    );

    return updated;
  }

  async deleteTrack(
    actorUserId: string,
    conferenceId: string,
    trackId: string,
    userRoles: RoleKind[],
  ) {
    if (maxRoleRank(userRoles) < maxRoleRank(['ORGANIZER'])) {
      throw new ForbiddenException('Insufficient permissions');
    }

    const conference = await this.loadConferenceRow(actorUserId, conferenceId, userRoles);

    const track = await withTenantContext(
      {
        userId: actorUserId,
        organizationId: conference.organizationId,
        conferenceId,
      },
      async (tx) =>
        tx.track.findFirst({
          where: { id: trackId, conferenceId, deletedAt: null },
        }),
    );

    if (!track) {
      throw new NotFoundException('Track not found');
    }

    assertScope(track, { conferenceId });

    await withTenantContext(
      {
        userId: actorUserId,
        organizationId: conference.organizationId,
        conferenceId,
      },
      async (tx) =>
        tx.track.update({
          where: { id: trackId },
          data: { deletedAt: new Date() },
        }),
    );

    await this.audit.log({
      actorUserId,
      organizationId: conference.organizationId,
      conferenceId,
      action: 'track.deleted',
      entity: 'track',
      entityId: trackId,
    });
  }

  /**
   * What the public submit page may show for one submit link. No sign-in is
   * needed, so this returns only the conference's name, its organiser, its
   * website and when submissions open and close.
   */
  async publicSubmitLink(token: string): Promise<PublicSubmitLink> {
    const rows = await withTenantContext(
      {},
      async (tx) =>
        tx.$queryRaw<
          Array<{
            conferenceName: string;
            organizationName: string;
            websiteUrl: string | null;
            timeZone: string | null;
            status: ConferenceStatus;
            opensAt: Date | null;
            closesAt: Date | null;
          }>
        >`
        SELECT "conferenceName", "organizationName", "websiteUrl", "timeZone", status,
          "opensAt", "closesAt"
        FROM public.app_public_submit_link(${token}::uuid)
      `,
    );
    const found = rows[0];
    if (!found) {
      return {
        state: 'INVALID',
        conferenceName: null,
        organizationName: null,
        websiteUrl: null,
        timeZone: null,
        submissionsOpenAt: null,
        submissionsCloseAt: null,
      };
    }
    const state =
      found.status === 'CFP_OPEN' ? 'OPEN' : found.status === 'DRAFT' ? 'NOT_OPEN_YET' : 'CLOSED';
    return {
      state,
      conferenceName: found.conferenceName,
      organizationName: found.organizationName,
      websiteUrl: found.websiteUrl,
      timeZone: found.timeZone,
      submissionsOpenAt: found.opensAt?.toISOString() ?? null,
      submissionsCloseAt: found.closesAt?.toISOString() ?? null,
    };
  }

  async joinAsAuthor(userId: string, token: string) {
    const user = await withTenantContext({ userId }, async (tx) =>
      tx.user.findFirst({ where: { id: userId, deletedAt: null } }),
    );

    if (!user) {
      throw new NotFoundException('User not found');
    }

    if (!user.emailVerified) {
      throw new ForbiddenException('Email verification required before joining as author');
    }

    // Resolve via SECURITY DEFINER: RLS conferences_api_select requires org membership,
    // which new authors do not have until after this join succeeds.
    const resolved = await withTenantContext(
      { userId },
      async (tx) =>
        tx.$queryRaw<
          Array<{
            id: string;
            organizationId: string;
            name: string;
            status: ConferenceStatus;
          }>
        >`
        SELECT id, "organizationId", name, status
        FROM public.app_resolve_conference_by_author_join_token(${token}::uuid)
      `,
    );
    const conference = resolved[0];

    if (!conference) {
      throw new NotFoundException('Invalid or expired submit link');
    }

    if (conference.status !== 'CFP_OPEN') {
      throw new ConflictException('Submissions are not open for this conference');
    }

    let alreadyMember = false;

    await withTenantContext(
      {
        userId,
        organizationId: conference.organizationId,
        conferenceId: conference.id,
      },
      async (tx) => {
        let membership = await tx.membership.findFirst({
          where: {
            userId,
            scope: 'CONFERENCE',
            organizationId: conference.organizationId,
            conferenceId: conference.id,
          },
          include: { roles: true },
        });

        if (!membership) {
          membership = await tx.membership.create({
            data: {
              id: generateId(),
              userId,
              organizationId: conference.organizationId,
              conferenceId: conference.id,
              scope: 'CONFERENCE',
            },
            include: { roles: true },
          });
        } else {
          alreadyMember = membership.roles.some((grant) => grant.role === 'AUTHOR');
        }

        const hasAuthor = membership.roles.some((grant) => grant.role === 'AUTHOR');
        if (!hasAuthor) {
          await tx.roleGrant.create({
            data: {
              id: generateId(),
              membershipId: membership.id,
              role: 'AUTHOR',
            },
          });
        }
      },
    );

    await this.audit.log({
      actorUserId: userId,
      organizationId: conference.organizationId,
      conferenceId: conference.id,
      action: 'author_join.accepted',
      entity: 'conference',
      entityId: conference.id,
      diff: { alreadyMember },
    });

    return {
      conferenceId: conference.id,
      conferenceName: conference.name,
      alreadyMember,
    };
  }

  async getAuthorJoinLink(userId: string, conferenceId: string, userRoles: RoleKind[]) {
    if (maxRoleRank(userRoles) < maxRoleRank(['ORGANIZER'])) {
      throw new ForbiddenException('Insufficient permissions to view submit link');
    }

    const conference = await this.loadConferenceRow(userId, conferenceId, userRoles);

    return {
      token: conference.authorJoinToken,
      urlPath: `/submit/${conference.authorJoinToken}`,
    };
  }

  async rotateAuthorJoinLink(userId: string, conferenceId: string, userRoles: RoleKind[]) {
    if (maxRoleRank(userRoles) < maxRoleRank(['ORGANIZER'])) {
      throw new ForbiddenException('Insufficient permissions to rotate submit link');
    }

    const conference = await this.loadConferenceRow(userId, conferenceId, userRoles);
    const newToken = generateId();

    await withTenantContext(
      {
        userId,
        organizationId: conference.organizationId,
        conferenceId,
      },
      async (tx) =>
        tx.conference.update({
          where: { id: conferenceId },
          data: {
            authorJoinToken: newToken,
            version: { increment: 1 },
          },
        }),
    );

    await this.audit.log({
      actorUserId: userId,
      organizationId: conference.organizationId,
      conferenceId,
      action: 'author_join_link.rotated',
      entity: 'conference',
      entityId: conferenceId,
    });

    return {
      token: newToken,
      urlPath: `/submit/${newToken}`,
    };
  }
}
