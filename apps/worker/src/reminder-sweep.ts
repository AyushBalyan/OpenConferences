import { operational } from './activity.js';
import type PgBoss from 'pg-boss';
import { getConfig } from '@openconferences/config/env';
import {
  conferencePhasesSelect,
  generateId,
  nameWithoutTitle,
  phaseClosesAt,
  renderEmailTemplate,
  withTenantContext,
  resolveNotificationTemplate,
  loadEmailProfile,
} from '@openconferences/db';
import type { ReminderSweepJobPayload } from '@openconferences/schemas';
import {
  CONFERENCE_SETTINGS,
  NOTIFICATION_SEND_JOB_NAME,
  effectiveReviewDeadline,
  resolveConferenceSettings,
} from '@openconferences/schemas';

export async function enqueueDirect(
  boss: PgBoss,
  input: {
    templateKey: string;
    to: string;
    context: Record<string, unknown>;
    organizationId: string;
    conferenceId: string;
    idempotencyKey: string;
    relatedEntity: string;
    relatedEntityId: string;
  },
): Promise<boolean> {
  const normalizedEmail = input.to.trim().toLowerCase();

  const prepared = await withTenantContext({}, async (tx) => {
    const suppressed = await tx.emailSuppression.findUnique({
      where: { email: normalizedEmail },
    });
    if (suppressed) return null;

    const existing = await tx.notificationLog.findUnique({
      where: { idempotencyKey: input.idempotencyKey },
    });
    if (existing) return null;

    const resolved = await resolveNotificationTemplate(tx, {
      key: input.templateKey,
      organizationId: input.organizationId,
      conferenceId: input.conferenceId,
    });
    if (resolved.status !== 'found') return null;
    const template = resolved.template;

    const profile = await loadEmailProfile(tx, {
      organizationId: input.organizationId,
      conferenceId: input.conferenceId,
    });
    const context = {
      contactEmail: profile.contactEmail ?? getConfig().mail.contactEmail,
      ...input.context,
    };
    const subject = renderEmailTemplate(template.subject, context, 'subject', profile);
    const html = renderEmailTemplate(template.bodyHtml, context, 'html', profile);
    const text = template.bodyText
      ? renderEmailTemplate(template.bodyText, context, 'text', profile)
      : undefined;
    const logId = generateId();

    await tx.notificationLog.create({
      data: {
        id: logId,
        organizationId: input.organizationId,
        conferenceId: input.conferenceId,
        templateKey: input.templateKey,
        templateVersion: template.version,
        toEmail: normalizedEmail,
        subject,
        renderedHtml: html,
        status: 'QUEUED',
        idempotencyKey: input.idempotencyKey,
        relatedEntity: input.relatedEntity,
        relatedEntityId: input.relatedEntityId,
      },
    });

    return { logId, subject, html, text, fromName: profile.senderName };
  });

  if (!prepared) return false;

  await boss.send(
    NOTIFICATION_SEND_JOB_NAME,
    {
      logId: prepared.logId,
      to: normalizedEmail,
      subject: prepared.subject,
      html: prepared.html,
      text: prepared.text,
      ...(prepared.fromName ? { fromName: prepared.fromName } : {}),
      tags: [input.templateKey],
      idempotencyKey: input.idempotencyKey,
    },
    { singletonKey: input.idempotencyKey },
  );

  return true;
}

export async function processReminderSweepJob(
  boss: PgBoss,
  payload: ReminderSweepJobPayload,
): Promise<{ enqueued: number }> {
  const kinds = payload.kind
    ? [payload.kind]
    : ([
        'review.reminder',
        'cameraready.reminder',
        'registration.early_bird_ending',
        'registration.deadline_reminder',
        'draft.reminder',
      ] as const);

  let enqueued = 0;
  const now = new Date();
  const webUrl = getConfig().webUrl.replace(/\/$/, '');
  const registrationUrl = (registration: { conferenceId: string; paperId: string }) =>
    `${webUrl}/c/${registration.conferenceId}/papers/${registration.paperId}?section=registration`;
  // How far ahead of a deadline a reminder goes out is a conference setting.
  // Queries look as far ahead as any conference may ask for; each row is then
  // checked against its own conference's lead time.
  const horizon = new Date(now.getTime() + MAX_LEAD_DAYS * DAY_MS);
  const dueSoon = (date: Date | null | undefined, conference: { settings?: unknown }): boolean =>
    Boolean(date && date >= now && date.getTime() <= now.getTime() + leadDays(conference) * DAY_MS);

  for (const kind of kinds) {
    if (kind === 'review.reminder') {
      const assignments = await withTenantContext({}, async (tx) =>
        tx.reviewerAssignment.findMany({
          where: {
            status: { in: ['ASSIGNED', 'ACCEPTED'] },
            paper: { status: { in: ['SUBMITTED', 'UNDER_REVIEW'] } },
            round: { reviewsReleasedAt: null, decisions: { none: {} } },
            OR: [{ review: { is: null } }, { review: { submittedAt: null } }],
            ...(payload.conferenceId ? { conferenceId: payload.conferenceId } : {}),
            conference: operational,
          },
          include: {
            reviewer: { select: { email: true, name: true } },
            paper: {
              select: {
                title: true,
                reviewRounds: { select: { id: true }, orderBy: { roundNumber: 'desc' }, take: 1 },
              },
            },
            conference: {
              select: { name: true, settings: true, phases: conferencePhasesSelect },
            },
            round: { select: { reviewDueAt: true } },
          },
        }),
      );

      for (const assignment of assignments) {
        if (assignment.paper.reviewRounds[0]?.id !== assignment.roundId) continue;
        const dueAt = effectiveReviewDeadline(
          assignment,
          assignment.round.reviewDueAt,
          phaseClosesAt(assignment.conference, 'REVIEW'),
        );
        if (!dueSoon(dueAt, assignment.conference)) continue;

        const sent = await enqueueDirect(boss, {
          templateKey: 'review.reminder',
          to: assignment.reviewer.email,
          context: {
            reviewerName: nameWithoutTitle(assignment.reviewer.name) || 'Reviewer',
            paperTitle: assignment.paper.title,
            dueAt: dueAt.toISOString(),
            conferenceName: assignment.conference.name,
            reviewUrl: `${webUrl}/c/${assignment.conferenceId}/my-reviews`,
          },
          organizationId: assignment.organizationId,
          conferenceId: assignment.conferenceId,
          idempotencyKey: `review-reminder-${assignment.id}-${dueAt.toISOString().slice(0, 10)}`,
          relatedEntity: 'ReviewerAssignment',
          relatedEntityId: assignment.id,
        });
        if (sent) enqueued += 1;
      }
    }

    if (kind === 'cameraready.reminder') {
      const papers = await withTenantContext({}, async (tx) =>
        tx.paper.findMany({
          where: {
            status: { in: ['DECISION_MADE', 'CAMERA_READY'] },
            ...(payload.conferenceId ? { conferenceId: payload.conferenceId } : {}),
            conference: operational,
          },
          include: {
            authorships: true,
            conference: {
              select: { name: true, settings: true, phases: conferencePhasesSelect },
            },
          },
        }),
      );

      for (const paper of papers) {
        const deadlineAt = phaseClosesAt(paper.conference, 'FINAL_VERSION');
        if (!deadlineAt || !dueSoon(deadlineAt, paper.conference)) continue;

        const author = paper.authorships.find((a) => a.isCorresponding) ?? paper.authorships[0];
        if (!author?.email) continue;

        const sent = await enqueueDirect(boss, {
          templateKey: 'cameraready.reminder',
          to: author.email,
          context: {
            paperTitle: paper.title,
            deadlineAt: deadlineAt.toISOString(),
            conferenceName: paper.conference.name,
            paperUrl: `${webUrl}/c/${paper.conferenceId}/papers/${paper.id}`,
          },
          organizationId: paper.organizationId,
          conferenceId: paper.conferenceId,
          idempotencyKey: `cameraready-reminder-${paper.id}`,
          relatedEntity: 'Paper',
          relatedEntityId: paper.id,
        });
        if (sent) enqueued += 1;
      }
    }

    if (kind === 'registration.deadline_reminder') {
      const registrations = await withTenantContext({}, async (tx) =>
        tx.registration.findMany({
          where: {
            // Only registrations that still owe money; a paid student awaiting approval does not.
            status: { in: ['PENDING', 'ADDITIONAL_PAYMENT_REQUIRED'] },
            ...(payload.conferenceId ? { conferenceId: payload.conferenceId } : {}),
            conference: operational,
            deadlineAt: { lte: horizon, gte: now },
          },
          include: {
            paper: { include: { authorships: true } },
            conference: { select: { name: true, settings: true } },
          },
        }),
      );

      for (const registration of registrations) {
        if (!dueSoon(registration.deadlineAt, registration.conference)) continue;
        const author =
          registration.paper.authorships.find((a) => a.isCorresponding) ??
          registration.paper.authorships[0];
        if (!author?.email) continue;

        const sent = await enqueueDirect(boss, {
          templateKey: 'registration.deadline_reminder',
          to: author.email,
          context: {
            paperTitle: registration.paper.title,
            deadlineAt: registration.deadlineAt.toISOString(),
            conferenceName: registration.conference.name,
            registrationUrl: registrationUrl(registration),
          },
          organizationId: registration.organizationId,
          conferenceId: registration.conferenceId,
          idempotencyKey: `registration-deadline-${registration.id}`,
          relatedEntity: 'Registration',
          relatedEntityId: registration.id,
        });
        if (sent) enqueued += 1;
      }
    }

    if (kind === 'registration.early_bird_ending') {
      const conferences = await withTenantContext({}, async (tx) =>
        tx.conference.findMany({
          where: { ...operational, ...(payload.conferenceId ? { id: payload.conferenceId } : {}) },
          include: { phases: conferencePhasesSelect },
        }),
      );

      for (const conference of conferences) {
        const conferenceEndsAt = phaseClosesAt(conference, 'EARLY_PRICE');
        const endingSoon = (date: Date | null): date is Date => dueSoon(date, conference);
        const conferenceEndingSoon = endingSoon(conferenceEndsAt);

        const registrations = await withTenantContext({}, async (tx) =>
          tx.registration.findMany({
            where: {
              conferenceId: conference.id,
              // Not yet paid and no price locked in: the only ones the early-bird rate can still help.
              status: 'PENDING',
              lockedTiming: null,
              // Outside the conference's own window, only papers given their own cut-off qualify.
              ...(conferenceEndingSoon
                ? {}
                : {
                    earlyBirdExtendedUntil: {
                      gte: now,
                      // One conference at a time here, so its own lead time is used.
                      lte: new Date(now.getTime() + leadDays(conference) * DAY_MS),
                    },
                  }),
            },
            include: {
              paper: { include: { authorships: true } },
              conference: { select: { name: true } },
            },
          }),
        );

        for (const registration of registrations) {
          const author =
            registration.paper.authorships.find((a) => a.isCorresponding) ??
            registration.paper.authorships[0];
          if (!author?.email) continue;

          // A paper's own cut-off applies when it is later than the conference's.
          const extendedUntil = registration.earlyBirdExtendedUntil;
          const extended = Boolean(
            extendedUntil && (!conferenceEndsAt || extendedUntil > conferenceEndsAt),
          );
          const earlyBirdEndsAt = extended ? extendedUntil : conferenceEndsAt;
          if (!endingSoon(earlyBirdEndsAt)) continue;

          const sent = await enqueueDirect(boss, {
            templateKey: 'registration.early_bird_ending',
            to: author.email,
            context: {
              paperTitle: registration.paper.title,
              earlyBirdEndsAt: earlyBirdEndsAt.toISOString(),
              conferenceName: registration.conference.name,
              registrationUrl: registrationUrl(registration),
            },
            organizationId: registration.organizationId,
            conferenceId: registration.conferenceId,
            // A new cut-off earns its own reminder, even if the first one was sent.
            idempotencyKey: extended
              ? `early-bird-${registration.id}-${earlyBirdEndsAt.toISOString()}`
              : `early-bird-${registration.id}`,
            relatedEntity: 'Registration',
            relatedEntityId: registration.id,
          });
          if (sent) enqueued += 1;
        }
      }
    }

    if (kind === 'draft.reminder') {
      const cutoff = new Date(now.getTime() - 3 * 24 * 60 * 60 * 1000);
      const drafts = await withTenantContext({}, async (tx) =>
        tx.paper.findMany({
          where: {
            status: 'DRAFT',
            createdAt: { lte: cutoff },
            ...(payload.conferenceId ? { conferenceId: payload.conferenceId } : {}),
            conference: {
              deletedAt: null,
              status: 'CFP_OPEN',
              // Submission has not closed: no submission phase that closed by now.
              phases: { none: { kind: 'SUBMISSION', closesAt: { lte: now } } },
            },
          },
          include: {
            submittedBy: { select: { email: true } },
            conference: {
              select: { name: true, status: true, phases: conferencePhasesSelect },
            },
          },
          take: 200,
        }),
      );

      for (const paper of drafts) {
        if (!isAbandonedDraft(paper, now)) continue;
        const email = paper.submittedBy.email?.trim();
        if (!email) continue;
        const sent = await enqueueDirect(boss, {
          templateKey: 'draft.reminder',
          to: email,
          context: {
            paperTitle: paper.title.trim() || 'Untitled draft',
            conferenceName: paper.conference.name,
            deadlineAt: submissionCloses(paper.conference)
              ? submissionCloses(paper.conference)!.toISOString()
              : 'Not set',
            draftUrl: `${webUrl}/c/${paper.conferenceId}/papers/${paper.id}`,
          },
          organizationId: paper.organizationId,
          conferenceId: paper.conferenceId,
          idempotencyKey: `draft-reminder-${paper.id}`,
          relatedEntity: 'Paper',
          relatedEntityId: paper.id,
        });
        if (sent) enqueued += 1;
      }
    }
  }

  return { enqueued };
}

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_LEAD_DAYS = CONFERENCE_SETTINGS['reminders.leadDays'].schema.maxValue ?? 30;

/** Days before a deadline that this conference wants its reminders sent. */
export function leadDays(conference: { settings?: unknown }): number {
  return resolveConferenceSettings(conference.settings).settings['reminders.leadDays'];
}

/** A draft left untouched this long gets one nudge. Not a deadline reminder, so not the lead time. */
const THREE_DAYS_MS = 3 * DAY_MS;

type SubmissionPhases = { kind: string; opensAt: Date | null; closesAt: Date | null }[];

function submissionCloses(conference: { phases: SubmissionPhases }): Date | null {
  return phaseClosesAt(conference, 'SUBMISSION');
}

export function isAbandonedDraft(
  paper: {
    status: string;
    createdAt: Date;
    conference: { status: string; phases: SubmissionPhases };
  },
  now: Date,
): boolean {
  if (paper.status !== 'DRAFT') return false;
  if (paper.conference.status !== 'CFP_OPEN') return false;
  const closesAt = submissionCloses(paper.conference);
  if (closesAt && closesAt.getTime() <= now.getTime()) {
    return false;
  }
  return now.getTime() - paper.createdAt.getTime() >= THREE_DAYS_MS;
}
