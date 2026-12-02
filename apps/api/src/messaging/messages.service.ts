import { BadRequestException, Injectable } from '@nestjs/common';
import { nameWithoutTitle, withTenantContext } from '@openconferences/db';
import {
  MESSAGE_RECIPIENT_LIMIT,
  type MessageAudience,
  type MessageRecipient,
  type SendMessageInput,
  type SendMessageResponse,
} from '@openconferences/schemas';
import { AuditService } from '../audit/audit.service';
import { NotificationService } from './notification.service';

interface Sender {
  userId: string;
  name: string;
}
interface Target {
  id: string;
  organizationId: string;
  name: string;
}

/**
 * A message from the people running a conference to its authors or its
 * reviewers (decision D22). It goes out as one email per person, through the
 * same queue and log as every other email.
 */
@Injectable()
export class MessagesService {
  constructor(
    private readonly notifications: NotificationService,
    private readonly audit: AuditService,
  ) {}

  /** Everyone a message to this audience would reach, one row per address. */
  async recipients(conferenceId: string, audience: MessageAudience): Promise<MessageRecipient[]> {
    const people = new Map<string, MessageRecipient>();
    if (audience === 'REVIEWERS') {
      const members = await withTenantContext({}, (tx) =>
        tx.membership.findMany({
          where: { conferenceId, scope: 'CONFERENCE', roles: { some: { role: 'REVIEWER' } } },
          select: { user: { select: { email: true, name: true } } },
        }),
      );
      for (const { user } of members) {
        const email = user.email.trim().toLowerCase();
        people.set(email, { email, name: user.name, papers: [] });
      }
    } else {
      // The corresponding author of each paper that was sent in and not withdrawn.
      const papers = await withTenantContext({}, (tx) =>
        tx.paper.findMany({
          where: {
            conferenceId,
            status: { notIn: ['DRAFT', 'WITHDRAWN', 'WITHDRAWN_NONPAYMENT'] },
          },
          select: {
            title: true,
            authorships: {
              orderBy: { order: 'asc' },
              select: { email: true, fullName: true, isCorresponding: true },
            },
          },
          orderBy: { submittedAt: 'asc' },
        }),
      );
      for (const paper of papers) {
        const author = paper.authorships.find((row) => row.isCorresponding) ?? paper.authorships[0];
        if (!author) continue;
        const email = author.email.trim().toLowerCase();
        const known = people.get(email);
        if (known) known.papers.push(paper.title);
        else people.set(email, { email, name: author.fullName, papers: [paper.title] });
      }
    }
    return [...people.values()].sort((a, b) => a.name.localeCompare(b.name));
  }

  async send(
    sender: Sender,
    conference: Target,
    input: SendMessageInput,
  ): Promise<SendMessageResponse> {
    const everyone = await this.recipients(conference.id, input.audience);
    let chosen = everyone;
    if (input.to) {
      const wanted = new Set(input.to.map((email) => email.trim().toLowerCase()));
      chosen = everyone.filter((person) => wanted.has(person.email));
      if (chosen.length !== wanted.size) {
        throw new BadRequestException(
          input.audience === 'AUTHORS'
            ? 'Some of these addresses are not corresponding authors of this conference'
            : 'Some of these addresses are not reviewers of this conference',
        );
      }
    }
    if (chosen.length === 0) {
      throw new BadRequestException(
        input.audience === 'AUTHORS'
          ? 'This conference has no authors to write to yet'
          : 'This conference has no reviewers to write to yet',
      );
    }
    if (chosen.length > MESSAGE_RECIPIENT_LIMIT) {
      throw new BadRequestException(
        `A message can go to at most ${MESSAGE_RECIPIENT_LIMIT} people at once`,
      );
    }

    let queuedCount = 0;
    for (const person of chosen) {
      const key = `message:${input.requestId}:${person.email}`;
      const before = await withTenantContext({}, (tx) =>
        tx.notificationLog.findUnique({ where: { idempotencyKey: key }, select: { id: true } }),
      );
      const queued = await this.notifications.enqueue({
        templateKey: 'conference.message',
        to: person.email,
        context: {
          messageSubject: input.subject,
          messageBody: input.body,
          recipientName: nameWithoutTitle(person.name) || 'colleague',
          senderName: sender.name,
          conferenceName: conference.name,
        },
        organizationId: conference.organizationId,
        conferenceId: conference.id,
        idempotencyKey: key,
        tags: ['conference.message'],
        relatedEntity: 'Message',
        relatedEntityId: input.requestId,
      });
      if (queued && !before) queuedCount += 1;
    }

    if (queuedCount > 0) {
      await this.audit.log({
        actorUserId: sender.userId,
        organizationId: conference.organizationId,
        conferenceId: conference.id,
        action: 'message.sent',
        entity: 'Message',
        entityId: input.requestId,
        diff: {
          audience: input.audience,
          subject: input.subject,
          recipientCount: chosen.length,
          queuedCount,
        },
      });
    }

    return {
      recipientCount: chosen.length,
      queuedCount,
      message:
        queuedCount === chosen.length
          ? `Message queued for ${queuedCount} ${queuedCount === 1 ? 'person' : 'people'}`
          : `Message queued for ${queuedCount} of ${chosen.length} people; the others were already sent it or do not accept email`,
    };
  }
}
