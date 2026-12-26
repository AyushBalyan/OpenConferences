import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { RoleKind } from '@openconferences/db';
import { withTenantContext } from '@openconferences/db';
import type {
  AddMemberInput,
  AddMemberResponse,
  RemoveMemberInput,
  RemoveMemberResponse,
  StaffRole,
} from '@openconferences/schemas';
import { AuditService } from '../audit/audit.service';
import { ConferenceService } from '../tenancy/conference.service';
import { RoleGrantService } from '../tenancy/role-grant.service';
import { canGrantRole } from '../tenancy/role-hierarchy';
import { InvitationsService, rolesInWords } from './invitations.service';

/**
 * Adding a person to a conference by email, and removing one. Someone with an
 * account gets the roles at once; someone without gets an invitation that
 * gives them on acceptance.
 */
@Injectable()
export class MembersService {
  constructor(
    private readonly conferences: ConferenceService,
    private readonly roleGrants: RoleGrantService,
    private readonly invitations: InvitationsService,
    private readonly audit: AuditService,
  ) {}

  async add(
    actorUserId: string,
    conferenceId: string,
    input: AddMemberInput,
    actorRoles: RoleKind[],
  ): Promise<AddMemberResponse> {
    const roles = [...new Set(input.roles)];
    for (const role of roles) {
      if (!canGrantRole(actorRoles, role)) {
        throw new ForbiddenException(
          'Cannot give a role equal to or above your own privilege level',
        );
      }
    }
    await this.conferences.loadConference(actorUserId, conferenceId, actorRoles);
    const email = input.email.trim().toLowerCase();

    const known = await withTenantContext({}, (tx) =>
      tx.user.findFirst({
        where: { email: { equals: email, mode: 'insensitive' }, deletedAt: null },
        select: { id: true, name: true },
      }),
    );

    if (known) {
      const addedRoles: StaffRole[] = [];
      for (const role of roles) {
        try {
          await this.roleGrants.grantRole(
            actorUserId,
            conferenceId,
            { userId: known.id, role, scope: 'CONFERENCE' },
            actorRoles,
          );
          addedRoles.push(role);
        } catch (error) {
          // Already having a role is not a failure of adding them.
          if (!(error instanceof ConflictException)) throw error;
        }
      }
      return {
        outcome: 'ADDED',
        email,
        addedRoles,
        message:
          addedRoles.length > 0
            ? `${known.name} is now ${rolesInWords(addedRoles)}`
            : `${known.name} already had these roles`,
      };
    }

    await this.invitations.issue(
      actorUserId,
      conferenceId,
      { email, delivery: 'EMAIL', ...(input.name ? { name: input.name } : {}) },
      actorRoles,
      roles,
    );
    return {
      outcome: 'INVITED',
      email,
      addedRoles: [],
      message: `${email} has no account yet and was sent an invitation`,
    };
  }

  async remove(
    actorUserId: string,
    conferenceId: string,
    input: RemoveMemberInput,
    actorRoles: RoleKind[],
  ): Promise<RemoveMemberResponse> {
    if (input.userId === actorUserId) {
      throw new BadRequestException('You cannot remove yourself from a conference');
    }
    const conference = await this.conferences.loadConference(actorUserId, conferenceId, actorRoles);
    const context = {
      userId: actorUserId,
      organizationId: conference.organizationId,
      conferenceId,
    };

    return withTenantContext(context, async (tx) => {
      const membership = await tx.membership.findFirst({
        where: { userId: input.userId, conferenceId, scope: 'CONFERENCE' },
        include: { roles: true, user: { select: { name: true } } },
      });
      if (!membership) {
        throw new NotFoundException('This person is not a member of the conference');
      }
      // Author comes from their papers, and stays with them.
      const removable = membership.roles.filter((grant) => grant.role !== 'AUTHOR');
      if (removable.length === 0) {
        throw new ConflictException(
          'This person is in the conference only as an author of a paper',
        );
      }
      for (const grant of removable) {
        if (!canGrantRole(actorRoles, grant.role)) {
          throw new ForbiddenException(
            'Cannot remove someone whose role is equal to or above your own',
          );
        }
      }
      if (removable.some((grant) => grant.role === 'REVIEWER')) {
        const unfinished = await tx.reviewerAssignment.count({
          where: {
            conferenceId,
            reviewerUserId: input.userId,
            status: { in: ['ASSIGNED', 'ACCEPTED'] },
          },
        });
        if (unfinished > 0) {
          throw new ConflictException(
            `Release their ${unfinished} unfinished ${unfinished === 1 ? 'review' : 'reviews'} first`,
          );
        }
      }

      await tx.roleGrant.deleteMany({ where: { id: { in: removable.map((grant) => grant.id) } } });
      const staysAsAuthor = membership.roles.length > removable.length;
      if (!staysAsAuthor) await tx.membership.delete({ where: { id: membership.id } });

      const removedRoles = removable.map((grant) => grant.role);
      await this.audit.log({
        actorUserId,
        organizationId: conference.organizationId,
        conferenceId,
        action: 'member.removed',
        entity: 'membership',
        entityId: membership.id,
        diff: { userId: input.userId, roles: removedRoles },
      });
      return {
        removedRoles,
        staysAsAuthor,
        message: staysAsAuthor
          ? `${membership.user.name} no longer helps run the conference, and stays as an author`
          : `${membership.user.name} is removed from the conference`,
      };
    });
  }
}
