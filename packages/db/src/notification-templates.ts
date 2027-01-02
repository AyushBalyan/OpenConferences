/**
 * Platform default notification templates (organizationId = null).
 * Used by migrations, seed sync, and integration test helpers.
 */

export type PlatformNotificationTemplate = {
  key: string;
  subject: string;
  bodyHtml: string;
  bodyText: string;
  variables: string[];
};

/** Letterhead for conference mail. Auth templates omit this. */
const CONFERENCE_BRAND = '{{conferenceName}}';

export type LayoutOptions = {
  headline: string;
  paragraphs: string[];
  details?: Array<{ label: string; value: string }>;
  cta?: { label: string; url: string };
  extraParagraphs?: string[];
  afterCtaParagraphs?: string[];
  steps?: string[];
  /** Heading above the numbered steps. */
  stepsTitle?: string;
  otp?: { code: string; expiresLabel: string };
  secondaryNote?: string;
  brand?: string | null;
  showBrandHeader?: boolean;
  /**
   * Closing lines. Conference mail signs off as the organising committee unless
   * a template writes its own closing or sets this to false.
   */
  signOff?: string | false;
};

type LetterInput = LayoutOptions & {
  key: string;
  subject: string;
  variables: string[];
};

/** Neutral palette — black, white, grey only. No accent colours. */
const INK = '#18181b';
const BODY = '#52525b';
const MUTED = '#71717a';
const FAINT = '#a1a1aa';
const LINE = '#e4e4e7';
const SURFACE = '#fafafa';
const PAGE = '#f4f4f5';
const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const MONO = 'ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace';
/** The address is filled in when the email is sent, so it is not tied to one conference. */
const MAIL_DISCLAIMER =
  'This is a system generated mail. For any queries contact: {{contactEmail}}';
const CONFERENCE_SIGN_OFF = 'Regards,<br>{{conferenceName}}';

function signOffFor(options: LayoutOptions, brand: string | null): string {
  if (options.signOff === false) return '';
  return options.signOff ?? (brand ? CONFERENCE_SIGN_OFF : '');
}

function p(inner: string): string {
  return `<p style="margin:0 0 16px;font-size:15px;line-height:1.65;color:${BODY};">${inner}</p>`;
}

function detailsBlock(rows: Array<{ label: string; value: string }>): string {
  const cells = rows
    .map(
      (row, index) => `<tr><td style="padding:${index === 0 ? '0' : '12px'} 0 0;">
<p style="margin:0;font-size:11px;line-height:1.4;letter-spacing:0.08em;text-transform:uppercase;color:${MUTED};">${row.label}</p>
<p style="margin:2px 0 0;font-size:15px;line-height:1.55;color:${INK};">${row.value}</p>
</td></tr>`,
    )
    .join('\n');

  return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:0 0 20px;background:${SURFACE};border:1px solid ${LINE};border-radius:8px;">
<tr><td style="padding:18px 20px;">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0">
${cells}
</table>
</td></tr>
</table>`;
}

export function buildEmailHtml(options: LayoutOptions): string {
  const brand = options.brand === undefined ? CONFERENCE_BRAND : options.brand;
  const eyebrow =
    brand && options.showBrandHeader !== false
      ? `<tr><td style="padding:22px 28px 0;">
<p style="margin:0;font-size:12px;line-height:1.4;letter-spacing:0.1em;text-transform:uppercase;font-weight:600;color:${MUTED};">${brand}</p>
</td></tr>`
      : '';

  const paragraphsHtml = options.paragraphs.map(p).join('\n');
  const detailsHtml = options.details?.length ? detailsBlock(options.details) : '';
  const extraHtml = (options.extraParagraphs ?? []).map(p).join('\n');
  const afterCtaHtml = (options.afterCtaParagraphs ?? []).map(p).join('\n');
  const stepsHtml = options.steps?.length
    ? `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:0 0 20px;background:${SURFACE};border:1px solid ${LINE};border-radius:8px;">
<tr><td style="padding:18px 20px;">
<p style="margin:0 0 12px;font-size:11px;line-height:1.4;letter-spacing:0.08em;text-transform:uppercase;color:${MUTED};">${options.stepsTitle ?? 'Steps'}</p>
${options.steps
  .map(
    (step, index) =>
      `<p style="margin:${index === 0 ? '0' : '10px'} 0 0;font-size:15px;line-height:1.55;color:${INK};"><span style="color:${MUTED};">${index + 1}.</span> ${step}</p>`,
  )
  .join('\n')}
</td></tr>
</table>`
    : '';

  const otpHtml = options.otp
    ? `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:0 0 16px;background:${SURFACE};border:1px solid ${LINE};border-radius:8px;">
<tr><td style="padding:20px;text-align:center;">
<p style="margin:0;font-size:32px;line-height:1.2;font-weight:700;letter-spacing:0.28em;color:${INK};font-family:${MONO};">${options.otp.code}</p>
<p style="margin:8px 0 0;font-size:13px;line-height:1.5;color:${MUTED};">${options.otp.expiresLabel}</p>
</td></tr>
</table>`
    : '';

  const ctaHtml = options.cta
    ? `<table role="presentation" cellspacing="0" cellpadding="0" style="margin:0 0 16px;">
<tr><td style="background:${INK};border-radius:6px;">
<a href="${options.cta.url}" style="display:inline-block;padding:13px 26px;font-size:15px;font-weight:600;color:#ffffff;text-decoration:none;">${options.cta.label}</a>
</td></tr>
</table>
<p style="margin:0 0 16px;font-size:13px;line-height:1.6;color:${MUTED};word-break:break-all;">If the button does not work, paste this address into your browser:<br>${options.cta.url}</p>`
    : '';

  const noteHtml = options.secondaryNote
    ? `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:4px 0 0;">
<tr><td style="padding:16px 0 0;border-top:1px solid ${LINE};">
<p style="margin:0;font-size:13px;line-height:1.6;color:${MUTED};">${options.secondaryNote}</p>
</td></tr>
</table>`
    : '';

  const signOff = signOffFor(options, brand);
  const signOffHtml = signOff ? p(signOff).replace('margin:0 0 16px', 'margin:0') : '';

  const footer = brand ? `This message was sent by ${brand}.` : 'This is an automated message.';

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${options.headline}</title>
</head>
<body style="margin:0;padding:0;background:${PAGE};font-family:${FONT};">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:${PAGE};padding:32px 16px;">
<tr><td align="center">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background:#ffffff;border:1px solid ${LINE};border-radius:10px;">
${eyebrow}
<tr><td style="padding:14px 28px 26px;">
<h1 style="margin:0 0 18px;font-size:21px;line-height:1.35;font-weight:600;color:${INK};">${options.headline}</h1>
${paragraphsHtml}
${detailsHtml}
${extraHtml}
${stepsHtml}
${otpHtml}
${ctaHtml}
${afterCtaHtml}
${signOffHtml}
${noteHtml}
</td></tr>
</table>
<p style="margin:20px 0 0;font-size:12px;line-height:1.6;color:${FAINT};text-align:center;">${footer}</p>
<p style="margin:8px 0 0;font-size:12px;line-height:1.6;color:${FAINT};text-align:center;">${MAIL_DISCLAIMER}</p>
</td></tr>
</table>
</body>
</html>`;
}

function toPlainText(value: string): string {
  return value
    .replace(/<a href="([^"]+)">([^<]*)<\/a>/g, '$2 <$1>')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/?(?:strong|em)>/g, '')
    .replace(/<\/?span[^>]*>/g, '');
}

function plainText(parts: LayoutOptions): string {
  const brand = parts.brand === undefined ? CONFERENCE_BRAND : parts.brand;
  const lines: string[] = [];
  if (brand) {
    lines.push(brand, '');
  }
  lines.push(
    parts.headline,
    '',
    ...parts.paragraphs.flatMap((paragraph) => [toPlainText(paragraph), '']),
  );
  if (parts.details?.length) {
    for (const row of parts.details) {
      lines.push(`${row.label}: ${row.value}`);
    }
    lines.push('');
  }
  for (const extra of parts.extraParagraphs ?? []) {
    lines.push(toPlainText(extra), '');
  }
  if (parts.steps?.length) {
    lines.push(parts.stepsTitle ?? 'Steps');
    parts.steps.forEach((step, index) => {
      lines.push(`${index + 1}. ${step}`);
    });
    lines.push('');
  }
  if (parts.otp) {
    lines.push(`Your code: ${parts.otp.code}`, parts.otp.expiresLabel, '');
  }
  if (parts.cta) {
    lines.push(`${parts.cta.label}: ${parts.cta.url}`, '');
  }
  for (const paragraph of parts.afterCtaParagraphs ?? []) {
    lines.push(toPlainText(paragraph), '');
  }
  const signOff = signOffFor(parts, brand);
  if (signOff) {
    lines.push(toPlainText(signOff), '');
  }
  if (parts.secondaryNote) {
    lines.push(parts.secondaryNote, '');
  }
  if (brand) {
    lines.push(`This message was sent by ${brand}.`);
  } else {
    lines.push('This is an automated message.');
  }
  lines.push('', MAIL_DISCLAIMER);
  return lines.join('\n').trim();
}

/** Every platform email's layout, by key, so an organisation's wording can be laid out the same way. */
const LAYOUTS = new Map<string, LetterInput>();

function letter(input: LetterInput): PlatformNotificationTemplate {
  LAYOUTS.set(input.key, input);
  const layout: LayoutOptions = {
    headline: input.headline,
    paragraphs: input.paragraphs,
    details: input.details,
    cta: input.cta,
    extraParagraphs: input.extraParagraphs,
    afterCtaParagraphs: input.afterCtaParagraphs,
    steps: input.steps,
    stepsTitle: input.stepsTitle,
    otp: input.otp,
    secondaryNote: input.secondaryNote,
    brand: input.brand,
    showBrandHeader: input.showBrandHeader,
    signOff: input.signOff,
  };
  return {
    key: input.key,
    subject: input.subject,
    bodyHtml: buildEmailHtml(layout),
    bodyText: plainText(layout),
    // Every layout ends with the contact line.
    variables: [...input.variables, 'contactEmail'],
  };
}

export const PLATFORM_NOTIFICATION_TEMPLATES: PlatformNotificationTemplate[] = [
  letter({
    key: 'reviewer.reminder_digest',
    showBrandHeader: false,
    subject: 'Review reminder: {{conferenceName}}',
    headline: 'Your outstanding reviews',
    paragraphs: [
      'Hello {{reviewerName}},',
      'The organisers of {{conferenceName}} have requested an update on these reviews. Each assignment has its own deadline.',
      '{{reviewItems}}',
    ],
    cta: { label: 'Open your reviews', url: '{{reviewUrl}}' },
    secondaryNote: 'Each deadline is shown with its time zone.',
    variables: ['conferenceName', 'reviewerName', 'reviewItems', 'reviewUrl'],
  }),
  letter({
    key: 'auth.email_verify',
    brand: null,
    subject: 'Your email verification code',
    headline: 'Verify your email address',
    paragraphs: [
      'Thanks for creating an account.',
      'Enter this code in the browser window where you signed up. Do not share this code with anyone.',
    ],
    otp: {
      code: '{{otp}}',
      expiresLabel: 'This code expires in {{expiresMinutes}} minutes.',
    },
    secondaryNote:
      'If you did not create an account, you can safely ignore this email. Someone else may have typed your address by mistake.',
    variables: ['otp', 'expiresMinutes'],
  }),
  letter({
    key: 'auth.password_reset',
    brand: null,
    subject: 'Reset your password',
    headline: 'Reset your password',
    paragraphs: [
      'We received a request to reset the password for your account.',
      'Open the link below to choose a new password. For your security, this link can only be used once.',
    ],
    cta: { label: 'Reset password', url: '{{resetUrl}}' },
    secondaryNote:
      'If you did not request a password reset, you can ignore this email. Your password will not change.',
    variables: ['resetUrl'],
  }),
  letter({
    key: 'auth.mfa_otp',
    brand: null,
    subject: 'Your verification code',
    headline: 'Your verification code',
    paragraphs: [
      'Use this code to finish signing in or enable two-factor authentication on your account.',
      'Enter the code in the browser window where you requested it. Do not share this code with anyone.',
    ],
    otp: {
      code: '{{otp}}',
      expiresLabel: 'This code expires in {{expiresMinutes}} minutes.',
    },
    secondaryNote:
      'If you did not request this code, you can ignore this email. Someone else may have typed your address by mistake.',
    variables: ['otp', 'expiresMinutes'],
  }),
  letter({
    key: 'submission.confirmed',
    subject: 'Submission received: {{paperTitle}}',
    headline: 'Submission confirmed',
    paragraphs: [
      'Your paper has been received for {{conferenceName}}.',
      'Please keep this message as a record of the submission.',
    ],
    details: [
      { label: 'Paper', value: '{{paperTitle}}' },
      { label: 'Corresponding author', value: '{{authorName}}' },
      { label: 'Email', value: '{{authorEmail}}' },
      { label: 'Affiliation', value: '{{authorAffiliation}}' },
      { label: 'Authors', value: '{{authorList}}' },
    ],
    cta: { label: 'View your submission', url: '{{paperUrl}}' },
    secondaryNote:
      'You will receive further updates by email as this submission moves through review.',
    variables: [
      'paperTitle',
      'paperUrl',
      'conferenceName',
      'authorName',
      'authorEmail',
      'authorAffiliation',
      'authorList',
    ],
  }),
  ...(['confirmed', 'ops_alert'] as const).map((audience) =>
    letter({
      key: `revision.${audience}`,
      subject:
        audience === 'confirmed'
          ? 'Revised manuscript received: {{submissionNumber}}'
          : 'Revised manuscript submitted: {{submissionNumber}}',
      headline:
        audience === 'confirmed' ? 'Revised manuscript received' : 'Revised manuscript submitted',
      paragraphs: [
        audience === 'confirmed'
          ? 'Your revised manuscript has passed the file check and has been submitted for the next review cycle at {{conferenceName}}.'
          : 'A revised manuscript has passed the file check. Assign reviewers for the next review cycle.',
      ],
      details: [
        { label: 'Paper ID', value: '{{submissionNumber}}' },
        { label: 'Paper title', value: '{{paperTitle}}' },
        { label: 'Corresponding author', value: '{{authorName}}' },
      ],
      cta: { label: 'View revised submission', url: '{{paperUrl}}' },
      signOff: audience === 'ops_alert' ? false : undefined,
      variables: ['conferenceName', 'submissionNumber', 'paperTitle', 'authorName', 'paperUrl'],
    }),
  ),
  letter({
    key: 'submission.ops_alert',
    subject: 'New submission: {{paperTitle}} ({{conferenceName}})',
    headline: 'New paper submission',
    paragraphs: ['A new paper has been submitted.'],
    details: [
      { label: 'Paper ID', value: '{{submissionNumber}}' },
      { label: 'Paper title', value: '{{paperTitle}}' },
      { label: 'Corresponding author email', value: '{{authorEmail}}' },
    ],
    cta: { label: 'View submission', url: '{{paperUrl}}' },
    signOff: false,
    secondaryNote: 'This is an operations alert for every new submission.',
    variables: ['paperTitle', 'conferenceName', 'authorEmail', 'paperUrl', 'submissionNumber'],
  }),
  letter({
    key: 'paper.withdrawn',
    subject: 'Submission withdrawn: {{paperTitle}}',
    headline: 'Submission withdrawn',
    paragraphs: [
      'The paper below has been withdrawn from {{conferenceName}}.',
      'If this was a mistake, contact the organisers.',
    ],
    details: [
      { label: 'Paper ID', value: '{{submissionNumber}}' },
      { label: 'Paper', value: '{{paperTitle}}' },
      { label: 'Reason', value: '{{reason}}' },
    ],
    cta: { label: 'View the submission', url: '{{paperUrl}}' },
    variables: ['paperTitle', 'conferenceName', 'submissionNumber', 'reason', 'paperUrl'],
  }),
  letter({
    key: 'paper.withdrawn.organizer',
    subject: 'Paper withdrawn: {{paperTitle}} ({{conferenceName}})',
    headline: 'A paper was withdrawn',
    paragraphs: ['{{actorName}} withdrew a paper from {{conferenceName}}.'],
    details: [
      { label: 'Paper ID', value: '{{submissionNumber}}' },
      { label: 'Paper', value: '{{paperTitle}}' },
      { label: 'Reason', value: '{{reason}}' },
      { label: 'Paid registration needs a refund', value: '{{refundNeeded}}' },
    ],
    cta: { label: 'View the submission', url: '{{paperUrl}}' },
    signOff: false,
    variables: [
      'paperTitle',
      'paperUrl',
      'conferenceName',
      'submissionNumber',
      'reason',
      'actorName',
      'refundNeeded',
    ],
  }),
  letter({
    key: 'draft.reminder',
    subject: 'Your draft for {{conferenceName}} is still open',
    headline: 'Finish or remove your draft',
    paragraphs: [
      'A paper you started for {{conferenceName}} is still a draft.',
      'You can finish it before the call closes, or delete it if you no longer plan to submit.',
    ],
    details: [
      { label: 'Paper', value: '{{paperTitle}}' },
      { label: 'Call closes', value: '{{deadlineAt}}' },
    ],
    cta: { label: 'Open draft', url: '{{draftUrl}}' },
    variables: ['paperTitle', 'conferenceName', 'deadlineAt', 'draftUrl'],
  }),
  letter({
    key: 'reviewer.invitation',
    subject: 'Reviewer invitation for {{conferenceName}}',
    headline: 'Reviewer invitation',
    paragraphs: [
      '{{greeting}}',
      'You have been invited to serve as a reviewer for {{conferenceName}}. The organisers would value your expertise in evaluating submissions for this conference.',
    ],
    stepsTitle: 'How to accept',
    steps: [
      'Press “Accept invitation” below. It signs you in with this email address and accepts the invitation in one step.',
      'If you are new, you will be asked for your name. A password is optional.',
      'We will email you when a paper is assigned to you. Until then there is nothing you need to do.',
    ],
    details: [{ label: 'Expires', value: '{{expiresAt}}' }],
    cta: { label: 'Accept invitation', url: '{{signupUrl}}' },
    secondaryNote:
      'To decline this invitation, open {{declineUrl}}. You will be asked to confirm; no login is needed.',
    variables: ['greeting', 'conferenceName', 'signupUrl', 'declineUrl', 'expiresAt'],
  }),
  letter({
    key: 'member.invitation',
    subject: 'Invitation to help run {{conferenceName}}',
    headline: 'Invitation',
    paragraphs: [
      '{{greeting}}',
      'You have been invited to join {{conferenceName}} as {{roleWords}}.',
    ],
    stepsTitle: 'How to accept',
    steps: [
      'Press “Accept invitation” below. It signs you in with this email address and accepts the invitation in one step.',
      'If you are new, you will be asked for your name. A password is optional.',
      'Running a conference needs a sign-in code by email each time you sign in. You will be asked to switch that on.',
    ],
    details: [{ label: 'Expires', value: '{{expiresAt}}' }],
    cta: { label: 'Accept invitation', url: '{{signupUrl}}' },
    secondaryNote:
      'To decline this invitation, open {{declineUrl}}. You will be asked to confirm; no login is needed.',
    variables: ['greeting', 'conferenceName', 'roleWords', 'signupUrl', 'declineUrl', 'expiresAt'],
  }),
  letter({
    key: 'assignment.notified',
    subject: 'Review request: {{paperTitle}}',
    headline: 'Review request',
    paragraphs: [
      'Dear {{reviewerName}},',
      'Thank you for reviewing for {{conferenceName}}.',
      'We would be grateful if you could review the paper below and submit your comments and recommendation by <strong>{{dueAt}}</strong>.',
    ],
    details: [
      { label: 'Paper', value: '{{paperTitle}}' },
      { label: 'Review cycle', value: '{{roundNumber}}' },
      { label: 'Review due', value: '{{dueAt}}' },
    ],
    extraParagraphs: [
      'Your valuable feedback will help us ensure the quality of the conference programme and assist the authors in improving their work.',
      'This manuscript is confidential and is shared with you only for review. Please do not copy, forward, or discuss it with anyone outside the review, and do not use its unpublished ideas in your own work. Kindly review the file as received, without altering it.',
      'Thank you for your time and valuable contribution to the conference.',
    ],
    cta: { label: 'Open your review', url: '{{reviewUrl}}' },
    variables: [
      'reviewerName',
      'paperTitle',
      'conferenceName',
      'roundNumber',
      'dueAt',
      'reviewUrl',
    ],
  }),
  letter({
    key: 'assignment.batch_notified',
    subject: 'Review requests for {{conferenceName}}',
    headline: 'Review requests',
    paragraphs: [
      'Dear {{reviewerName}},',
      'Thank you for reviewing for {{conferenceName}}. We would be grateful if you could review these papers. Each has its own date.',
      '{{paperItems}}',
    ],
    extraParagraphs: [
      'These manuscripts are confidential and are shared with you only for review. Please do not copy, forward, or discuss them with anyone outside the review, and do not use their unpublished ideas in your own work.',
      'If you cannot review one of them, you can decline it with a reason from your list of reviews.',
    ],
    cta: { label: 'Open your reviews', url: '{{reviewUrl}}' },
    variables: ['reviewerName', 'conferenceName', 'paperItems', 'reviewUrl'],
  }),
  letter({
    key: 'assignment.released',
    subject: 'You no longer need to review: {{paperTitle}}',
    headline: 'A review is no longer needed',
    paragraphs: [
      'Dear {{reviewerName}},',
      'The organisers of {{conferenceName}} have taken you off the paper below, so you no longer need to review it. Any draft you saved is kept but will not be used.',
    ],
    details: [{ label: 'Paper', value: '{{paperTitle}}' }],
    extraParagraphs: ['Thank you for the time you gave to it.'],
    cta: { label: 'Open your reviews', url: '{{reviewUrl}}' },
    variables: ['reviewerName', 'conferenceName', 'paperTitle', 'reviewUrl'],
  }),
  letter({
    key: 'conference.message',
    subject: '{{messageSubject}}',
    headline: '{{messageSubject}}',
    paragraphs: [
      'Dear {{recipientName}},',
      // Keeps the line breaks the sender typed.
      '<span style="white-space:pre-line;">{{messageBody}}</span>',
    ],
    signOff: 'Regards,<br>{{senderName}}<br>{{conferenceName}}',
    variables: ['messageSubject', 'recipientName', 'messageBody', 'senderName', 'conferenceName'],
  }),
  letter({
    key: 'review.reminder',
    subject: 'Review reminder: {{paperTitle}}',
    headline: 'Review reminder',
    paragraphs: [
      'Dear {{reviewerName}},',
      'This is a reminder to complete your review for {{conferenceName}}.',
      'Your current deadline is shown below. If it has passed, please submit your review or contact the organisers.',
    ],
    details: [
      { label: 'Paper', value: '{{paperTitle}}' },
      { label: 'Due date', value: '{{dueAt}}' },
    ],
    cta: { label: 'Open review assignments', url: '{{reviewUrl}}' },
    variables: ['reviewerName', 'paperTitle', 'dueAt', 'conferenceName', 'reviewUrl'],
  }),
  letter({
    key: 'reviewer.welcome',
    subject: 'Thank you for joining {{conferenceName}} as a reviewer',
    headline: 'Welcome to the review team',
    paragraphs: [
      'Dear {{reviewerName}},',
      'Thank you for accepting our invitation to review for {{conferenceName}}. We appreciate your time and expertise.',
      'Paper assignments will follow. We’ll email you whenever a new paper is ready for your review.',
    ],
    cta: { label: 'Go to reviewer dashboard', url: '{{dashboardUrl}}' },
    variables: ['reviewerName', 'conferenceName', 'dashboardUrl'],
  }),
  letter({
    key: 'review.thank_you',
    subject: 'Thank you for your review: {{paperTitle}}',
    headline: 'Thank you for your review',
    paragraphs: [
      'Dear {{reviewerName}},',
      'Thank you for submitting your review of "{{paperTitle}}" for {{conferenceName}}.',
      'Your comments have been received and will be taken into account in the decision.',
    ],
    details: [
      { label: 'Paper ID', value: '{{submissionNumber}}' },
      { label: 'Paper', value: '{{paperTitle}}' },
    ],
    variables: ['reviewerName', 'paperTitle', 'conferenceName', 'submissionNumber'],
  }),
  letter({
    key: 'decision.accepted',
    subject: 'Paper accepted — {{submissionNumber}} | {{conferenceName}}',
    headline: 'Paper accepted',
    paragraphs: [
      'Dear {{authorName}},',
      'We are pleased to tell you that your paper has been <strong>accepted</strong> for <em>{{conferenceName}}</em>.',
    ],
    details: [
      { label: 'Paper ID', value: '{{submissionNumber}}' },
      { label: 'Paper Title', value: '{{paperTitle}}' },
    ],
    extraParagraphs: [
      'Congratulations on this achievement!',
      '{{rationaleBlock}}',
      'Sign in to see what happens next for your paper:',
    ],
    cta: { label: 'Login to registration', url: '{{registrationUrl}}' },
    afterCtaParagraphs: ['If you have any difficulty signing in, reply to this email.'],
    variables: [
      'authorName',
      'conferenceName',
      'submissionNumber',
      'paperTitle',
      'rationaleBlock',
      'registrationUrl',
    ],
  }),
  letter({
    key: 'decision.notified',
    subject: 'Decision on your submission: {{paperTitle}}',
    headline: 'Decision on your submission',
    paragraphs: [
      'Dear {{authorName}},',
      'A decision has been made on your submission to {{conferenceName}}.',
    ],
    details: [
      { label: 'Paper ID', value: '{{submissionNumber}}' },
      { label: 'Paper', value: '{{paperTitle}}' },
      { label: 'Decision', value: '{{outcomeLabel}}' },
    ],
    extraParagraphs: ['{{rationaleBlock}}', '{{acceptBlock}}'],
    cta: { label: 'View your submission', url: '{{paperUrl}}' },
    variables: [
      'authorName',
      'submissionNumber',
      'paperTitle',
      'outcomeLabel',
      'rationaleBlock',
      'acceptBlock',
      'paperUrl',
      'conferenceName',
    ],
  }),
  letter({
    key: 'review.released',
    subject: 'Reviewer feedback available: {{paperTitle}}',
    headline: 'Reviewer feedback released',
    paragraphs: [
      'Review feedback for your submission to {{conferenceName}} is now available.',
      'You can read the reviews now, and respond to them if the conference asks for a response.',
    ],
    details: [{ label: 'Paper', value: '{{paperTitle}}' }],
    cta: { label: 'Read the reviews', url: '{{paperUrl}}' },
    variables: ['paperTitle', 'conferenceName', 'paperUrl'],
  }),
  letter({
    key: 'cameraready.reminder',
    subject: 'Final version due soon: {{paperTitle}}',
    headline: 'Final version deadline approaching',
    paragraphs: [
      'Your accepted paper for {{conferenceName}} needs its final version.',
      'Please upload the final PDF before the deadline below.',
    ],
    details: [
      { label: 'Paper', value: '{{paperTitle}}' },
      { label: 'Deadline', value: '{{deadlineAt}}' },
    ],
    cta: { label: 'Upload the final version', url: '{{paperUrl}}' },
    variables: ['paperTitle', 'deadlineAt', 'conferenceName', 'paperUrl'],
  }),
  letter({
    key: 'registration.early_bird_ending',
    subject: 'Early-bird registration ends soon: {{paperTitle}}',
    headline: 'Early-bird registration ending soon',
    paragraphs: [
      'Early-bird registration pricing for your accepted paper at {{conferenceName}} will end soon.',
      'Complete your registration before the early-bird deadline to lock in the reduced rate.',
    ],
    details: [
      { label: 'Paper', value: '{{paperTitle}}' },
      { label: 'Early-bird ends', value: '{{earlyBirdEndsAt}}' },
    ],
    cta: { label: 'Complete registration', url: '{{registrationUrl}}' },
    secondaryNote: 'After this date, standard registration fees will apply.',
    variables: ['paperTitle', 'earlyBirdEndsAt', 'conferenceName', 'registrationUrl'],
  }),
  letter({
    key: 'registration.confirmed',
    subject: 'Payment received — {{paperTitle}}',
    headline: 'Payment received',
    paragraphs: ['Thank you — your registration payment has been received for the paper below.'],
    details: [
      { label: 'Paper', value: '{{paperTitle}}' },
      { label: 'Amount paid', value: '{{amountFormatted}}' },
      { label: 'Transaction ID', value: '{{transactionId}}' },
    ],
    cta: { label: 'View registration and invoice', url: '{{registrationUrl}}' },
    secondaryNote: 'Keep this email for your records.',
    variables: [
      'paperTitle',
      'amountFormatted',
      'transactionId',
      'registrationUrl',
      'conferenceName',
    ],
  }),
  letter({
    key: 'registration.verification_approved',
    subject: 'Student verification approved: {{paperTitle}}',
    headline: 'Student verification approved',
    paragraphs: [
      'Your student status documentation has been reviewed and approved.',
      'Your registration now reflects the approved student rate. No further action is required.',
    ],
    details: [{ label: 'Paper', value: '{{paperTitle}}' }],
    cta: { label: 'View registration', url: '{{registrationUrl}}' },
    variables: ['paperTitle', 'conferenceName', 'registrationUrl'],
  }),
  letter({
    key: 'registration.student_rate_rejected',
    subject: 'Student rate not approved: {{paperTitle}}',
    headline: 'Student rate not approved',
    paragraphs: [
      'Your student document for the paper below was reviewed, and the student rate was not approved.',
      '{{nextStep}}',
    ],
    details: [
      { label: 'Paper', value: '{{paperTitle}}' },
      { label: 'Reason', value: '{{reason}}' },
    ],
    cta: { label: 'Open registration', url: '{{registrationUrl}}' },
    variables: ['paperTitle', 'reason', 'nextStep', 'conferenceName', 'registrationUrl'],
  }),
  letter({
    key: 'registration.clarification_requested',
    subject: 'Action needed: student verification for {{paperTitle}}',
    headline: 'Student verification — clarification needed',
    paragraphs: [
      'We need additional documents to complete your student verification.',
      'Please review the committee note below and upload the requested materials when you sign in.',
    ],
    details: [
      { label: 'Paper', value: '{{paperTitle}}' },
      { label: 'Committee note', value: '{{note}}' },
    ],
    cta: { label: 'Upload documents', url: '{{registrationUrl}}' },
    secondaryNote: 'Your registration may remain on hold until verification is complete.',
    variables: ['paperTitle', 'note', 'conferenceName', 'registrationUrl'],
  }),
  letter({
    key: 'registration.additional_payment_required',
    subject: 'Additional registration payment required: {{paperTitle}}',
    headline: 'Additional payment required',
    paragraphs: [
      'Your student document was reviewed, and the student rate was not approved.',
      'The regular fee now applies. Please pay the remaining amount below to complete your registration.',
    ],
    details: [
      { label: 'Paper', value: '{{paperTitle}}' },
      { label: 'Reason', value: '{{reason}}' },
      { label: 'Additional amount due', value: '{{amountFormatted}}' },
      { label: 'Pay by', value: '{{deadlineAt}}' },
    ],
    cta: { label: 'Pay the remaining amount', url: '{{registrationUrl}}' },
    variables: [
      'paperTitle',
      'reason',
      'amountFormatted',
      'deadlineAt',
      'conferenceName',
      'registrationUrl',
    ],
  }),
  letter({
    key: 'registration.deadline_reminder',
    subject: 'Registration deadline approaching: {{paperTitle}}',
    headline: 'Registration deadline approaching',
    paragraphs: [
      'Your accepted paper still requires completed registration and payment.',
      'Please complete registration before the deadline below.',
    ],
    details: [
      { label: 'Paper', value: '{{paperTitle}}' },
      { label: 'Registration deadline', value: '{{deadlineAt}}' },
    ],
    cta: { label: 'Complete registration', url: '{{registrationUrl}}' },
    variables: ['paperTitle', 'deadlineAt', 'conferenceName', 'registrationUrl'],
  }),
  letter({
    key: 'registration.discarded',
    subject: 'Registration discarded, payment not received: {{paperTitle}}',
    headline: 'Registration discarded',
    paragraphs: [
      'Your registration has been discarded because payment was not received by the deadline.',
      'If you believe this is a mistake, please contact the conference organisers.',
    ],
    details: [{ label: 'Paper', value: '{{paperTitle}}' }],
    cta: { label: 'View the submission', url: '{{paperUrl}}' },
    variables: ['paperTitle', 'conferenceName', 'paperUrl'],
  }),
];

/**
 * The parts of an email an organisation may reword, as plain text. The
 * details table, the numbered steps, the button's address and the footer stay
 * the product's own.
 */
export type EmailWordingParts = {
  headline: string;
  /** Paragraphs before the details. */
  opening: string[];
  /** Paragraphs after the details. */
  closing: string[];
  /** The text on the button, for an email that has one. */
  buttonLabel: string | null;
};

export type PlatformEmailWording = {
  key: string;
  subject: string;
  parts: EmailWordingParts;
  /** The names in double braces this email can fill in. */
  variables: string[];
  /** What the product adds around the parts, for showing beside the editor. */
  fixed: { details: string[]; hasSteps: boolean; hasButton: boolean };
};

/** Plain text typed by a person, safe inside the HTML of an email. Names in double braces are kept. */
function escapeTyped(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\r?\n/g, '<br>');
}

/** A paragraph of a platform layout as the plain text an organiser edits. */
function asTyped(html: string): string {
  return toPlainText(html)
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .trim();
}

/** The standard wording of a platform email, split into the parts that can be reworded. */
export function platformEmailWording(key: string): PlatformEmailWording | null {
  const layout = LAYOUTS.get(key);
  if (!layout) return null;
  return {
    key,
    subject: layout.subject,
    parts: {
      headline: asTyped(layout.headline),
      opening: layout.paragraphs.map(asTyped).filter(Boolean),
      closing: (layout.extraParagraphs ?? []).map(asTyped).filter(Boolean),
      buttonLabel: layout.cta ? asTyped(layout.cta.label) : null,
    },
    variables: [...layout.variables, 'contactEmail'],
    fixed: {
      details: (layout.details ?? []).map((row) => row.label),
      hasSteps: Boolean(layout.steps?.length),
      hasButton: Boolean(layout.cta),
    },
  };
}

/**
 * An email laid out like the platform's own, with an organisation's wording
 * in place of the parts it may change. Null for a key the platform does not send.
 */
export function buildEmailFromParts(
  key: string,
  parts: EmailWordingParts,
): { bodyHtml: string; bodyText: string; variables: string[] } | null {
  const layout = LAYOUTS.get(key);
  if (!layout) return null;
  const reworded: LayoutOptions = {
    ...layout,
    headline: escapeTyped(parts.headline),
    paragraphs: parts.opening.map(escapeTyped),
    extraParagraphs: parts.closing.map(escapeTyped),
    cta: layout.cta
      ? { label: escapeTyped(parts.buttonLabel ?? layout.cta.label), url: layout.cta.url }
      : undefined,
  };
  return {
    bodyHtml: buildEmailHtml(reworded),
    bodyText: plainText(reworded),
    variables: [...layout.variables, 'contactEmail'],
  };
}
