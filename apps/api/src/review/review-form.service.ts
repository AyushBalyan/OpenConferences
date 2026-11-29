import { Injectable } from '@nestjs/common';
import type { Prisma, RoleKind } from '@openconferences/db';
import { withTenantContext } from '@openconferences/db';
import {
  STANDARD_REVIEW_FORM,
  parseReviewFormDefinition,
  type ReviewFormDefinition,
  type ReviewFormDto,
} from '@openconferences/schemas';
import { ConferenceService } from '../tenancy/conference.service';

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

@Injectable()
export class ReviewFormService {
  constructor(private readonly conferences: ConferenceService) {}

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
