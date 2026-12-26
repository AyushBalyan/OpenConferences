import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  generateId,
  withTenantContext,
  type Organization,
  type RoleKind,
} from '@openconferences/db';
import type { CreateOrganizationInput, UpdateOrganizationInput } from '@openconferences/schemas';
import { mapOrganization } from './tenancy.mapper';
import { AuditService } from '../audit/audit.service';
import { maxRoleRank } from './role-hierarchy';
import {
  paginateItems,
  prismaCursorArgs,
  resolveLimit,
  type CursorPaginationOptions,
} from '../common/pagination/cursor';

@Injectable()
export class OrganizationService {
  constructor(private readonly audit: AuditService) {}

  async listForUser(userId: string, userRoles: RoleKind[], options: CursorPaginationOptions = {}) {
    const limit = resolveLimit(options.limit);
    const isPlatformAdmin = userRoles.includes('PLATFORM_ADMIN');

    const orgs = await withTenantContext({ userId }, async (tx) => {
      if (isPlatformAdmin) {
        return tx.organization.findMany({
          where: { deletedAt: null },
          orderBy: { name: 'asc' },
          ...prismaCursorArgs(options, limit),
        });
      }

      const memberships = await tx.membership.findMany({
        where: { userId },
        select: { organizationId: true },
      });

      const orgIds = [...new Set(memberships.map((m) => m.organizationId))];
      if (orgIds.length === 0) return [];

      return tx.organization.findMany({
        where: { id: { in: orgIds }, deletedAt: null },
        orderBy: { name: 'asc' },
        ...prismaCursorArgs(options, limit),
      });
    });

    const page = paginateItems(orgs, limit, (org) => org.id);
    return {
      data: page.data.map(mapOrganization),
      nextCursor: page.nextCursor,
    };
  }

  async getById(
    userId: string,
    organizationId: string,
    _userRoles: RoleKind[],
  ): Promise<Organization> {
    const org = await withTenantContext({ userId, organizationId }, async (tx) =>
      tx.organization.findFirst({
        where: { id: organizationId, deletedAt: null },
      }),
    );

    if (!org) {
      throw new NotFoundException('Organization not found');
    }

    return org;
  }

  async create(
    actorUserId: string,
    input: CreateOrganizationInput,
    userRoles: RoleKind[],
  ): Promise<Organization> {
    if (!userRoles.includes('PLATFORM_ADMIN')) {
      throw new ForbiddenException('Only platform administrators can create organizations');
    }

    try {
      const org = await withTenantContext({ userId: actorUserId }, async (tx) =>
        tx.organization.create({
          data: {
            id: generateId(),
            slug: input.slug,
            name: input.name,
          },
        }),
      );

      await this.audit.log({
        actorUserId,
        organizationId: org.id,
        action: 'organization.created',
        entity: 'organization',
        entityId: org.id,
        diff: { slug: org.slug, name: org.name },
      });

      return org;
    } catch (error) {
      if (error instanceof Error && error.message.includes('Unique constraint')) {
        throw new ConflictException('Organization slug already exists');
      }
      throw error;
    }
  }

  async update(
    actorUserId: string,
    organizationId: string,
    input: UpdateOrganizationInput,
    userRoles: RoleKind[],
  ): Promise<Organization> {
    const grantorMax = maxRoleRank(userRoles);
    if (grantorMax < maxRoleRank(['ORG_ADMIN'])) {
      throw new ForbiddenException('Insufficient permissions');
    }

    await this.getById(actorUserId, organizationId, userRoles);

    const org = await withTenantContext({ userId: actorUserId, organizationId }, async (tx) =>
      tx.organization.update({
        where: { id: organizationId },
        // The contract has already validated every field; undefined means "leave as it is".
        data: definedOnly(input),
      }),
    );

    await this.audit.log({
      actorUserId,
      organizationId,
      action: 'organization.updated',
      entity: 'organization',
      entityId: org.id,
      diff: definedOnly(input),
    });

    return org;
  }
}

function definedOnly<T extends Record<string, unknown>>(input: T): Partial<T> {
  return Object.fromEntries(
    Object.entries(input).filter(([, value]) => value !== undefined),
  ) as Partial<T>;
}
