import { Injectable } from '@nestjs/common';
import type { RoleKind } from '@openconferences/db';
import {
  withTenantContext,
  phaseClosesAt,
  conferencePhasesSelect,
  submissionWindowOf,
} from '@openconferences/db';
import type { MeDashboard } from '@openconferences/schemas';
import { effectiveReviewDeadline, effectiveConferenceStatus } from '@openconferences/schemas';
import { effectiveRolesForConference, mergeRolesByConference } from '../tenancy/membership-roles';

const ORGANIZER_SURFACE_ROLES: RoleKind[] = ['ORGANIZER', 'ORG_ADMIN', 'CHAIR', 'PLATFORM_ADMIN'];
const CREATE_CONFERENCE_ROLES: RoleKind[] = ['ORG_ADMIN', 'PLATFORM_ADMIN'];

@Injectable()
export class MeDashboardService {
  async getDashboard(userId: string): Promise<MeDashboard> {
    const [papers, assignments, memberships] = await withTenantContext({ userId }, async (tx) =>
      Promise.all([
        tx.paper.findMany({
          where: {
            OR: [{ submittedById: userId }, { authorships: { some: { userId } } }],
          },
          include: {
            conference: { select: { id: true, name: true, slug: true } },
          },
          orderBy: { updatedAt: 'desc' },
          take: 50,
        }),
        tx.reviewerAssignment.findMany({
          where: {
            reviewerUserId: userId,
            status: { notIn: ['DECLINED', 'REPLACED'] },
            round: { decisions: { none: { outcome: { in: ['ACCEPT', 'REJECT'] } } } },
          },
          include: {
            paper: { select: { title: true, submittedAt: true } },
            round: { select: { roundNumber: true, reviewDueAt: true } },
            conference: {
              select: { id: true, name: true, slug: true, phases: conferencePhasesSelect },
            },
          },
          orderBy: [{ dueAt: 'asc' }, { createdAt: 'desc' }],
          take: 50,
        }),
        tx.membership.findMany({
          where: { userId },
          include: {
            roles: true,
            conference: {
              select: {
                id: true,
                name: true,
                slug: true,
                status: true,
                organizationId: true,
                phases: conferencePhasesSelect,
              },
            },
          },
        }),
      ]),
    );

    const conferenceMemberships = memberships.filter((m) => m.conferenceId && m.conference);
    const orgIds = [...new Set(conferenceMemberships.map((m) => m.organizationId))];
    const conferenceIds = conferenceMemberships
      .map((m) => m.conferenceId)
      .filter((id): id is string => id !== null);

    const orgMemberships = await withTenantContext({ userId }, async (tx) =>
      tx.membership.findMany({
        where: {
          userId,
          OR: [
            { conferenceId: { in: conferenceIds }, scope: 'CONFERENCE' },
            { organizationId: { in: orgIds }, scope: 'ORGANIZATION' },
          ],
        },
        include: { roles: true },
      }),
    );

    const { rolesByConferenceId, rolesByOrganizationId } = mergeRolesByConference(orgMemberships);

    const conferenceSummaries = conferenceMemberships
      .filter((membership) => membership.conference)
      .map((membership) => {
        const conference = membership.conference!;
        const myRoles = effectiveRolesForConference(
          conference.id,
          conference.organizationId,
          rolesByConferenceId,
          rolesByOrganizationId,
        );
        return {
          id: conference.id,
          name: conference.name,
          slug: conference.slug,
          status: effectiveConferenceStatus(submissionWindowOf(conference)),
          myRoles,
        };
      });

    // Any of these roles is enough. Comparing against the highest of them
    // listed a conference only for a platform admin.
    const organizerConferences = conferenceSummaries.filter((conference) =>
      conference.myRoles.some((role) => ORGANIZER_SURFACE_ROLES.includes(role)),
    );

    const authorConferences = conferenceSummaries.filter((conference) =>
      conference.myRoles.includes('AUTHOR'),
    );

    const reviewerConferences = conferenceSummaries.filter((conference) =>
      conference.myRoles.includes('REVIEWER'),
    );

    const canCreateConference = memberships.some((membership) =>
      membership.roles.some((grant) => CREATE_CONFERENCE_ROLES.includes(grant.role)),
    );

    return {
      authoredPapers: papers.map((paper) => ({
        id: paper.id,
        conferenceId: paper.conferenceId,
        conferenceName: paper.conference.name,
        conferenceSlug: paper.conference.slug,
        title: paper.title,
        submissionNumber: paper.submissionNumber,
        submittedAt: paper.submittedAt?.toISOString() ?? null,
        status: paper.status,
        updatedAt: paper.updatedAt.toISOString(),
      })),
      reviewerAssignments: assignments.map((assignment) => ({
        id: assignment.id,
        conferenceId: assignment.conferenceId,
        conferenceName: assignment.conference.name,
        conferenceSlug: assignment.conference.slug,
        paperId: assignment.paperId,
        paperTitle: assignment.paper.title,
        paperSubmittedAt: assignment.paper.submittedAt?.toISOString() ?? null,
        status: assignment.status,
        dueAt: effectiveReviewDeadline(
          assignment,
          assignment.round.reviewDueAt,
          phaseClosesAt(assignment.conference, 'REVIEW'),
        ).toISOString(),
        roundNumber: assignment.round.roundNumber,
      })),
      authorConferences,
      reviewerConferences,
      organizerConferences,
      canCreateConference,
    };
  }
}
