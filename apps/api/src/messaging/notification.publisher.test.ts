import { beforeEach, describe, expect, it, vi } from 'vitest';

const getConfigMock = vi.fn();

vi.mock('@openconferences/config/env', () => ({
  getConfig: () => getConfigMock(),
}));

import { NotificationPublisher } from './notification.publisher';
import { PLATFORM_NOTIFICATION_TEMPLATES } from '@openconferences/db';
import { renderTemplate } from './template-renderer';

describe('payment confirmation email', () => {
  it('includes the paper, exact currency amount, provider transaction ID and registration link in both formats', async () => {
    const enqueue = vi.fn().mockResolvedValue('notification-id');
    const publisher = new NotificationPublisher({ enqueue } as never);
    await publisher.publishPaymentCaptured({
      to: 'registered-author@example.test',
      conferenceId: 'conference',
      organizationId: 'organization',
      paperTitle: 'Safe <Research>',
      amountFormatted: '4250.00 INR',
      transactionId: 'pay_Razorpay123',
      registrationUrl: 'https://example.test/registration',
      paymentId: 'internal-payment-id',
      idempotencyKey: 'payment-captured-internal-payment-id',
    });
    const mail = enqueue.mock.calls[0]![0];
    expect(mail.to).toBe('registered-author@example.test');
    expect(mail.idempotencyKey).toBe('payment-captured-internal-payment-id');
    const template = PLATFORM_NOTIFICATION_TEMPLATES.find((t) => t.key === mail.templateKey)!;
    for (const body of [template.bodyHtml, template.bodyText]) {
      const rendered = renderTemplate(body, { ...mail.context, conferenceName: 'Conference 2026' });
      for (const expected of [
        'Safe &lt;Research&gt;',
        '4250.00 INR',
        'pay_Razorpay123',
        'https://example.test/registration',
      ]) {
        expect(rendered).toContain(expected);
      }
      expect(rendered).not.toContain('participation is confirmed');
    }
  });
});

describe('NotificationPublisher.publishPaperSubmitted', () => {
  const enqueue = vi.fn();
  const publisher = new NotificationPublisher({ enqueue } as never);

  const payload = {
    to: 'author@example.com',
    paperId: 'paper-1',
    paperTitle: 'A Study',
    conferenceName: 'ICAM 2026',
    conferenceId: 'conf-1',
    organizationId: 'org-1',
    authorEmail: 'author@example.com',
    idempotencyKey: 'submission-confirmed-paper-1',
  };

  beforeEach(() => {
    enqueue.mockReset();
    enqueue.mockResolvedValue('log-1');
    getConfigMock.mockReset();
  });

  it('enqueues only the author confirmation when ops email is unset', async () => {
    getConfigMock.mockReturnValue({ mail: {}, webUrl: 'http://localhost:3000' });

    await publisher.publishPaperSubmitted(payload);

    expect(enqueue).toHaveBeenCalledTimes(1);
    expect(enqueue.mock.calls[0]?.[0]).toMatchObject({
      templateKey: 'submission.confirmed',
      to: 'author@example.com',
      context: {
        paperTitle: 'A Study',
        conferenceName: 'ICAM 2026',
        authorName: '',
        authorEmail: 'author@example.com',
        authorAffiliation: '—',
        authorList: '',
      },
    });
  });

  it('enqueues an ops alert when SUBMISSION_ALERT_EMAIL is set', async () => {
    getConfigMock.mockReturnValue({
      mail: { submissionAlertEmail: 'ops@example.com' },
      webUrl: 'http://localhost:3000/',
    });

    await publisher.publishPaperSubmitted(payload);

    expect(enqueue).toHaveBeenCalledTimes(2);
    expect(enqueue.mock.calls[1]?.[0]).toMatchObject({
      templateKey: 'submission.ops_alert',
      to: 'ops@example.com',
      idempotencyKey: 'submission-ops-alert-paper-1',
      context: {
        paperTitle: 'A Study',
        conferenceName: 'ICAM 2026',
        authorEmail: 'author@example.com',
        paperUrl: 'http://localhost:3000/dashboard/conferences/conf-1/submissions/paper-1',
      },
    });
  });

  it('skips the ops alert when it would email the corresponding author', async () => {
    getConfigMock.mockReturnValue({
      mail: { submissionAlertEmail: 'AUTHOR@example.com' },
      webUrl: 'http://localhost:3000',
    });

    await publisher.publishPaperSubmitted(payload);

    expect(enqueue).toHaveBeenCalledTimes(1);
    expect(enqueue.mock.calls[0]?.[0].templateKey).toBe('submission.confirmed');
  });
});

describe('NotificationPublisher.publishPaperWithdrawn', () => {
  const enqueue = vi.fn();
  const publisher = new NotificationPublisher({ enqueue } as never);

  beforeEach(() => {
    enqueue.mockReset();
    enqueue.mockResolvedValue('log-1');
  });

  it('uses a per-recipient idempotency key and the author template', async () => {
    await publisher.publishPaperWithdrawn({
      to: 'author@example.com',
      audience: 'author',
      paperId: 'paper-1',
      paperTitle: 'A Study',
      submissionNumber: 'SUBCONF-K7Q4',
      conferenceName: 'ICAM 2026',
      conferenceId: 'conf-1',
      organizationId: 'org-1',
      reason: 'Submitting elsewhere',
      idempotencyKey: 'paper-withdrawn-paper-1-author@example.com',
    });

    expect(enqueue).toHaveBeenCalledWith(
      expect.objectContaining({
        templateKey: 'paper.withdrawn',
        idempotencyKey: 'paper-withdrawn-paper-1-author@example.com',
        context: expect.objectContaining({ reason: 'Submitting elsewhere' }),
      }),
    );
  });
});

describe('review coordination notifications', () => {
  const enqueue = vi.fn();
  const publisher = new NotificationPublisher({ enqueue } as never);
  beforeEach(() => {
    enqueue.mockReset();
    enqueue.mockResolvedValue('job-id');
    getConfigMock.mockReturnValue({ webUrl: 'http://localhost:3000/' });
  });
  const payload = {
    to: 'reviewer@example.test',
    conferenceId: 'conference',
    organizationId: 'organization',
    conferenceName: 'Conference',
    paperTitle: 'Paper',
    dueAt: '2030-10-10T10:00:00Z',
    assignmentId: 'assignment',
    idempotencyKey: 'daily-reminder',
  };
  it('provides the effective deadline and conference review link to reminders', async () => {
    expect(await publisher.publishReviewReminder(payload)).toBe(true);
    expect(enqueue).toHaveBeenCalledWith(
      expect.objectContaining({
        templateKey: 'review.reminder',
        context: expect.objectContaining({
          dueAt: payload.dueAt,
          reviewUrl:
            'http://localhost:3000/dashboard/conferences/conference/reviews/my-assignments',
        }),
        relatedEntityId: 'assignment',
      }),
    );
  });
  it('renders the saved individual deadline in both assignment email formats', async () => {
    await publisher.publishReviewerAssigned({
      ...payload,
      reviewerName: 'Reviewer',
      roundNumber: 2,
    });
    const mail = enqueue.mock.calls[0]![0];
    const template = PLATFORM_NOTIFICATION_TEMPLATES.find((row) => row.key === mail.templateKey)!;
    for (const body of [template.bodyHtml, template.bodyText!]) {
      const rendered = renderTemplate(body, mail.context);
      expect(rendered).toContain(payload.dueAt);
      expect(rendered).toContain(
        'http://localhost:3000/dashboard/conferences/conference/reviews/my-assignments',
      );
      expect(rendered).not.toContain('within 7 days');
      expect(rendered).not.toContain('{{dueAt}}');
    }
  });
  it('reports a suppressed reminder or replacement assignment email honestly', async () => {
    enqueue.mockResolvedValue(null);
    expect(await publisher.publishReviewReminder(payload)).toBe(false);
    expect(
      await publisher.publishReviewerAssigned({
        ...payload,
        reviewerName: 'Reviewer',
        roundNumber: 1,
      }),
    ).toBe(false);
  });
});

describe('combined acceptance email', () => {
  const registrationUrl =
    'https://example.test/dashboard/conferences/conf/submissions/paper?section=registration';
  const payload = {
    to: 'author@example.test',
    conferenceId: 'conf',
    organizationId: 'org',
    paperTitle: 'Safe <Research>',
    conferenceName: 'Example Research Conference',
    authorName: 'Dr. Mira Sharma',
    submissionNumber: 'CONF-A1',
    registrationUrl,
    outcomeLabel: 'Accept',
    rationaleBlock: '',
    acceptBlock: '',
    decisionId: 'decision',
    idempotencyKey: 'decision-paper-round',
  };
  it('sends one acceptance email with dynamic branding, personal paper details, and registration link', async () => {
    getConfigMock.mockReturnValue({
      mail: { contactEmail: 'help@example.test' },
      webUrl: 'https://example.test',
    });
    const enqueue = vi.fn().mockResolvedValue('notification');
    await new NotificationPublisher({ enqueue } as never).publishDecisionNotified(payload);
    expect(enqueue).toHaveBeenCalledOnce();
    const input = enqueue.mock.calls[0]![0];
    expect(input).toMatchObject({
      templateKey: 'decision.accepted',
      relatedEntity: 'Decision',
      // Replies go to the configured contact address, not one fixed conference.
      replyTo: 'help@example.test',
    });
    const template = PLATFORM_NOTIFICATION_TEMPLATES.find((t) => t.key === input.templateKey)!;
    expect(renderTemplate(template.subject, input.context)).toBe(
      'Paper accepted — CONF-A1 | Example Research Conference',
    );
    for (const body of [template.bodyHtml, template.bodyText]) {
      const rendered = renderTemplate(body, input.context);
      // The name is used as the author wrote it; no title is assumed.
      expect(rendered).toContain('Dear Dr. Mira Sharma,');
      expect(rendered).toContain('Safe &lt;Research&gt;');
      expect(rendered).toContain('CONF-A1');
      expect(rendered).toContain(registrationUrl);
      expect(rendered).toContain('This message was sent by Example Research Conference.');
      // The platform letter states no terms of one organiser.
      expect(rendered).toContain('accepted');
      expect(rendered).not.toMatch(/proceedings|camera-ready|must register/i);
      expect(rendered).not.toContain('15–17 December 2026');
      expect(rendered).not.toContain('ICAMCDS-2026');
      expect(rendered).not.toContain('{{');
      expect(rendered.indexOf(registrationUrl)).toBeLessThan(
        rendered.indexOf('If you have any difficulty signing in'),
      );
    }
    expect(renderTemplate(template.bodyText, input.context)).not.toMatch(/<\/?(?:strong|em|br)/);
  });
  it.each(['Reject', 'Minor revision', 'Major revision'])(
    'keeps the ordinary decision email for %s',
    async (outcomeLabel) => {
      const enqueue = vi.fn().mockResolvedValue('notification');
      await new NotificationPublisher({ enqueue } as never).publishDecisionNotified({
        ...payload,
        outcomeLabel,
      });
      expect(enqueue).toHaveBeenCalledWith(
        expect.objectContaining({ templateKey: 'decision.notified' }),
      );
    },
  );
  it('does not queue an acceptance with a missing registration link', async () => {
    const enqueue = vi.fn();
    await expect(
      new NotificationPublisher({ enqueue } as never).publishDecisionNotified({
        ...payload,
        registrationUrl: undefined,
      }),
    ).rejects.toThrow('requires the paper registration link');
    expect(enqueue).not.toHaveBeenCalled();
  });
});

describe('student-rate rejection emails', () => {
  const base = {
    to: 'author@example.test',
    conferenceId: 'conf',
    organizationId: 'org',
    paperId: 'paper',
    paperTitle: 'Accepted paper',
    verificationId: 'verification',
    idempotencyKey: 'verification-reject-verification',
  };
  const render = async (mail: { templateKey: string; context: Record<string, unknown> }) => {
    const { renderEmailTemplate } = await import('@openconferences/db');
    const template = PLATFORM_NOTIFICATION_TEMPLATES.find((t) => t.key === mail.templateKey)!;
    const context = { conferenceName: 'Example Conference', ...mail.context };
    return {
      subject: renderEmailTemplate(template.subject, context, 'subject'),
      html: renderEmailTemplate(template.bodyHtml, context, 'html'),
      text: renderEmailTemplate(template.bodyText, context, 'text'),
    };
  };
  beforeEach(() => {
    getConfigMock.mockReturnValue({
      mail: { contactEmail: 'help@example.test' },
      webUrl: 'https://example.test/',
    });
  });

  it('tells an unpaid author why, that the regular rate applies, and where to go', async () => {
    const enqueue = vi.fn().mockResolvedValue('notification');
    await new NotificationPublisher({ enqueue } as never).publishStudentRateRejected({
      ...base,
      reason: 'The ID has expired.\nPlease use a current one next time.',
      paidInFull: false,
    });
    const mail = enqueue.mock.calls[0]![0];
    expect(mail.templateKey).toBe('registration.student_rate_rejected');
    const { subject, html, text } = await render(mail);
    expect(subject).toBe('Student rate not approved: Accepted paper');
    // The reason keeps its line break instead of running together.
    expect(html).toContain('The ID has expired.<br>Please use a current one next time.');
    expect(html).toContain('now at the regular rate');
    expect(html).toContain(
      'href="https://example.test/dashboard/conferences/conf/submissions/paper?section=registration"',
    );
    expect(text).toContain('Reason: The ID has expired.');
    expect(html).not.toContain('We need additional documents');
  });

  it('does not ask for money when the payment already covers the regular fee', async () => {
    const enqueue = vi.fn().mockResolvedValue('notification');
    await new NotificationPublisher({ enqueue } as never).publishStudentRateRejected({
      ...base,
      reason: 'Not a student document.',
      paidInFull: true,
    });
    const { text } = await render(enqueue.mock.calls[0]![0]);
    expect(text).toContain('no further payment is needed');
  });

  it('asks a paid author only for the difference, with the reason and a readable deadline', async () => {
    const enqueue = vi.fn().mockResolvedValue('notification');
    await new NotificationPublisher({ enqueue } as never).publishAdditionalPaymentRequired({
      ...base,
      reason: 'Not a student document.',
      amountFormatted: '50.00 USD',
      deadlineAt: '2026-12-01T18:29:59.000Z',
      registrationId: 'registration',
    });
    const mail = enqueue.mock.calls[0]![0];
    expect(mail.templateKey).toBe('registration.additional_payment_required');
    const { subject, text, html } = await render(mail);
    expect(subject).toBe('Additional registration payment required: Accepted paper');
    expect(text).toContain('Reason: Not a student document.');
    expect(text).toContain('Additional amount due: 50.00 USD');
    expect(text).toContain('Pay by: December 1, 2026 at 6:29 PM UTC');
    expect(text).not.toContain('2026-12-01T');
    expect(html).toContain('?section=registration"');
  });
});

describe('decision email for a paper that was not accepted', () => {
  it('greets the author, links to the submission and leaves no gap when there is no note', async () => {
    getConfigMock.mockReturnValue({
      mail: { contactEmail: 'help@example.test' },
      webUrl: 'https://example.test',
    });
    const enqueue = vi.fn().mockResolvedValue('notification');
    await new NotificationPublisher({ enqueue } as never).publishDecisionNotified({
      to: 'author@example.test',
      conferenceId: 'conf',
      organizationId: 'org',
      paperTitle: 'Graphs & trees',
      conferenceName: 'Example Conference',
      authorName: 'Mira Sharma',
      submissionNumber: 'CONF-A1',
      paperUrl: 'https://example.test/dashboard/conferences/conf/submissions/paper',
      outcomeLabel: 'Not accepted',
      rationaleBlock: '',
      acceptBlock: 'Thank you for your submission.',
      decisionId: 'decision',
      idempotencyKey: 'decision-paper-round',
    });
    const mail = enqueue.mock.calls[0]![0];
    expect(mail.templateKey).toBe('decision.notified');
    const { renderEmailTemplate } = await import('@openconferences/db');
    const template = PLATFORM_NOTIFICATION_TEMPLATES.find((t) => t.key === mail.templateKey)!;
    const context = { contactEmail: 'help@example.test', ...mail.context };
    // Subjects are plain text, so an ampersand is not turned into an entity.
    expect(renderEmailTemplate(template.subject, context, 'subject')).toBe(
      'Decision on your submission: Graphs & trees',
    );
    const html = renderEmailTemplate(template.bodyHtml, context, 'html');
    expect(html).toContain('Dear Mira Sharma,');
    expect(html).toContain('CONF-A1');
    expect(html).toContain('Not accepted');
    expect(html).toContain(
      'href="https://example.test/dashboard/conferences/conf/submissions/paper"',
    );
    expect(html).toContain('For any queries contact: help@example.test');
    expect(html).not.toMatch(/<p\b[^>]*>\s*<\/p>/);
    expect(html).not.toContain('{{');
  });
});

describe('reviewer invitation greeting', () => {
  it('uses the name when one is known, without a title, and "Hello," when not', async () => {
    const { invitationGreeting } = await import('./notification.publisher');
    expect(invitationGreeting('Mira Castell')).toBe('Dear Mira Castell,');
    expect(invitationGreeting('Prof. Mira Castell')).toBe('Dear Mira Castell,');
    expect(invitationGreeting(undefined)).toBe('Hello,');
    expect(invitationGreeting('  ')).toBe('Hello,');
  });

  it('is passed to the invitation email', async () => {
    const enqueue = vi.fn().mockResolvedValue('notification-id');
    const publisher = new NotificationPublisher({ enqueue } as never);
    await publisher.publishReviewerInvitation({
      to: 'reviewer@example.org',
      conferenceId: 'conference',
      organizationId: 'organisation',
      conferenceName: 'Example Conference',
      reviewerName: 'Mira Castell',
      signupUrl: 'https://example.org/join',
      expiresAt: '1 January 2027',
      invitationId: 'invitation',
      idempotencyKey: 'key',
    });
    expect(enqueue.mock.calls[0]?.[0].context.greeting).toBe('Dear Mira Castell,');
  });
});
