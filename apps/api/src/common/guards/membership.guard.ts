import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import type { RoleKind } from '@openconferences/db';
import { conferencePhasesSelect, prisma, withTenantContext } from '@openconferences/db';
import type { AuthenticatedRequest } from './auth.guard';
import { MFA_REQUIRED_KEY, REQUIRED_ROLES_KEY, REQUIRE_MEMBERSHIP_KEY } from './guard.constants';
import { MFA_REQUIRED_ROLES } from '../../tenancy/role-hierarchy';
import { rememberConference } from '../request-context';

export type MembershipRequest = AuthenticatedRequest & {
  roleGrants?: RoleKind[];
  conferenceId?: string;
  organizationId?: string;
};

function resolveRouteScope(request: Request): {
  conferenceId?: string;
  organizationId?: string;
} {
  const path = request.path ?? request.url ?? '';
  const params = request.params ?? {};

  if (params.conferenceId) {
    return { conferenceId: params.conferenceId as string };
  }

  if (params.organizationId) {
    return { organizationId: params.organizationId as string };
  }

  if (path.includes('/conferences/') && params.id) {
    return { conferenceId: params.id as string };
  }

  const conferenceMatch = path.match(/\/conferences\/([^/]+)/);
  if (conferenceMatch?.[1]) {
    return { conferenceId: conferenceMatch[1] };
  }

  if (path.includes('/organizations/') && params.id) {
    return { organizationId: params.id as string };
  }

  return {};
}

/**
 * Loads role grants for the route scope and enforces RBAC (§5.3).
 * Use together with AuthGuard: @UseGuards(AuthGuard, MembershipGuard)
 */
@Injectable()
export class MembershipGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<MembershipRequest>();

    const user = request.user;
    if (!user) {
      throw new ForbiddenException('Authentication required');
    }

    const { conferenceId, organizationId } = resolveRouteScope(request);

    request.conferenceId = conferenceId;
    request.organizationId = organizationId;

    // One transaction: the conference (for its organisation), then the caller's
    // memberships there. Neither rule on memberships or role grants looks at the
    // organisation in context, so it need not be known before the transaction begins.
    const { conference, memberships } = await withTenantContext(
      { userId: user.id, conferenceId, organizationId },
      async (tx) => {
        const found =
          conferenceId && !organizationId
            ? await tx.conference.findFirst({
                where: { id: conferenceId, deletedAt: null },
                // With its phases, which is how services ask for it.
                include: { phases: conferencePhasesSelect },
              })
            : null;
        const resolvedOrganizationId = organizationId ?? found?.organizationId;
        const scoped = await tx.membership.findMany({
          where: {
            userId: user.id,
            ...(conferenceId
              ? {
                  // Roles held in the conference, and those held across its organisation.
                  OR: [
                    { conferenceId, scope: 'CONFERENCE' },
                    ...(resolvedOrganizationId
                      ? [{ organizationId: resolvedOrganizationId, scope: 'ORGANIZATION' as const }]
                      : []),
                  ],
                }
              : resolvedOrganizationId
                ? { organizationId: resolvedOrganizationId, scope: 'ORGANIZATION' }
                : {}),
          },
          include: { roles: true },
        });
        return { conference: found, memberships: scoped };
      },
    );

    if (conference) {
      request.organizationId = conference.organizationId;
      // Services ask for the same row under the same context; they need not read it again.
      rememberConference(user.id, conference);
      if (
        ['COMPLETED', 'ARCHIVED'].includes(conference.status) &&
        !['GET', 'HEAD', 'OPTIONS'].includes(request.method)
      ) {
        const path = request.path.replace(/\/$/, '');
        const lifecycle =
          request.method === 'PATCH' &&
          path.endsWith('/status') &&
          conference.status === 'COMPLETED';
        const settlement =
          /\/(payment\/verify|refund|student-verifications\/[^/]+\/review|download)$/.test(path);
        if (!lifecycle && !settlement)
          throw new ForbiddenException('This conference is closed for changes.');
      }
    }

    const roleGrants = [
      ...new Set(memberships.flatMap((membership) => membership.roles.map((grant) => grant.role))),
    ];

    request.roleGrants = roleGrants;

    const requireMembership = this.reflector.getAllAndOverride<boolean>(REQUIRE_MEMBERSHIP_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (requireMembership && (conferenceId || organizationId) && roleGrants.length === 0) {
      throw new NotFoundException('Resource not found');
    }

    const requiredRoles = this.reflector.getAllAndOverride<RoleKind[] | undefined>(
      REQUIRED_ROLES_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (requiredRoles && requiredRoles.length > 0) {
      const hasRole = requiredRoles.some((role) => roleGrants.includes(role));
      if (!hasRole) {
        throw new ForbiddenException('Insufficient permissions');
      }
    }

    const mfaRequired = this.reflector.getAllAndOverride<boolean>(MFA_REQUIRED_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    // Someone who is a chair, an organiser or an organisation admin here acts
    // with those powers on every route in this scope, including the ones that
    // only ask for membership (reading all reviews, revenue, another person's
    // paper). So the second sign-in step is required of them everywhere, not
    // only on routes that name their role (decision D22).
    const actsWithPrivilege =
      Boolean(conferenceId || organizationId) &&
      roleGrants.some((role) => MFA_REQUIRED_ROLES.includes(role));

    const privilegedAction =
      mfaRequired ||
      actsWithPrivilege ||
      (requiredRoles?.some((role) => MFA_REQUIRED_ROLES.includes(role)) ?? false);

    if (privilegedAction) {
      // Read from the database, not the session: a session can lag behind a change to this.
      const userRecord = await prisma.user.findUnique({
        where: { id: user.id },
        select: { twoFactorEnabled: true },
      });
      if (!userRecord?.twoFactorEnabled) {
        throw new ForbiddenException('Multi-factor authentication is required for this action');
      }
    }

    return true;
  }
}
