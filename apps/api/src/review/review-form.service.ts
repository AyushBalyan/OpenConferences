import { ConflictException, ForbiddenException, Injectable } from '@nestjs/common';
import type { Prisma, RoleKind } from '@openconferences/db';
import { withTenantContext } from '@openconferences/db';
import {
  STANDARD_REVIEW_FORM,
  parseReviewFormDefinition,
  type ReviewFormDefinition,
  type ReviewFormDto,
  type UpdateReviewFormInput,
} from '@openconferences/schemas';
import { AuditService } from '../audit/audit.service';
import { ConferenceService } from '../tenancy/conference.service';
import { maxRoleRank } from '../tenancy/role-hierarchy';

export type CurrentReviewForm = {
  version: number;
  definition: ReviewFormDefinition;
  createdAt: Date;
};

/**
 * The form new reviews are written against: the highest version the
 * conference has. Every conference has version 1 from the moment it exists.
 */
export async function currentReviewForm(
  tx: Prisma.TransactionClient,
  conferenceId: string,
): Promise<CurrentReviewForm> {
  const row = await tx.reviewForm.findFirst({
    where: { conferenceId },
    orderBy: { version: 'desc' },
  });
  if (!row) return { version: 1, definition: STANDARD_REVIEW_FORM, createdAt: new Date(0) };
  return {
    version: row.version,
    definition: parseReviewFormDefinition(row.definition).definition,
    createdAt: row.createdAt,
  };
}

/** The form a review was written against. Falls back to the current one. */
export async function reviewFormAtVersion(
  tx: Prisma.TransactionClient,
  conferenceId: string,
  version: number,
): Promise<CurrentReviewForm> {
  const row = await tx.reviewForm.findUnique({
    where: { conferenceId_version: { conferenceId, version } },
  });
  if (!row) return currentReviewForm(tx, conferenceId);
  return {
    version: row.version,
    definition: parseReviewFormDefinition(row.definition).definition,
    createdAt: row.createdAt,
  };
}

@Injectable()
export class ReviewFormService {
  constructor(
    private readonly conferences: ConferenceService,
    private readonly audit: AuditService,
  ) {}

  /**
   * Changes the form by adding a version. Earlier versions stay as they are,
   * so reviews already written keep the questions they answered. Drafts move
   * to the new version the next time they are saved.
   */
  async update(
    userId: string,
    conferenceId: string,
    input: UpdateReviewFormInput,
    roles: RoleKind[],
  ): Promise<ReviewFormDto> {
    if (maxRoleRank(roles) < maxRoleRank(['ORGANIZER'])) {
      throw new ForbiddenException('Insufficient permissions');
    }
    const conference = await this.conferences.loadConference(userId, conferenceId, roles);
    const stale = 'The review form was changed by someone else. Reload it and try again.';
    const context = { userId, conferenceId, organizationId: conference.organizationId };

    const created = await withTenantContext(context, async (tx) => {
      const current = await currentReviewForm(tx, conferenceId);
      if (current.version !== input.version) throw new ConflictException(stale);
      if (JSON.stringify(current.definition) === JSON.stringify(input.definition)) return current;
      try {
        const row = await tx.reviewForm.create({
          data: {
            organizationId: conference.organizationId,
            conferenceId,
            version: current.version + 1,
            definition: input.definition as Prisma.InputJsonObject,
            createdById: userId,
          },
        });
        return { version: row.version, definition: input.definition, createdAt: row.createdAt };
      } catch (error) {
        // Two saves at once: the unique rule on conference and version lets one through.
        if ((error as { code?: string }).code === 'P2002') throw new ConflictException(stale);
        throw error;
      }
    });

    if (created.version !== input.version) {
      await this.audit.log({
        actorUserId: userId,
        organizationId: conference.organizationId,
        conferenceId,
        action: 'conference.review_form_updated',
        entity: 'conference',
        entityId: conferenceId,
        diff: { fromVersion: input.version, toVersion: created.version },
      });
    }

    return {
      version: created.version,
      definition: created.definition,
      createdAt: created.createdAt.toISOString(),
    };
  }

  /** The current form, for anyone who belongs to the conference. */
  async getCurrent(
    userId: string,
    conferenceId: string,
    roles: RoleKind[],
  ): Promise<ReviewFormDto> {
    const conference = await this.conferences.loadConference(userId, conferenceId, roles);
    const form = await withTenantContext(
      { userId, conferenceId, organizationId: conference.organizationId },
      (tx) => currentReviewForm(tx, conferenceId),
    );
    return {
      version: form.version,
      definition: form.definition,
      createdAt: form.createdAt.toISOString(),
    };
  }
}
