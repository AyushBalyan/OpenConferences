export type PlatformOutreachTemplate = {
  key: string;
  name: string;
  subject: string;
  bodyHtml: string;
  bodyText: string;
  variables: string[];
};

// The closing line with the contact address is added when the email is sent.

export const PLATFORM_OUTREACH_TEMPLATES: PlatformOutreachTemplate[] = [
  {
    key: 'tpc_invitation',
    name: 'Committee invitation',
    subject: 'Invitation to join the programme committee of {{conferenceName}}',
    bodyHtml: `<p>Dear {{name}},</p>
<p>We would like to invite you to serve on the programme committee of {{conferenceName}}.</p>
<p>Given your expertise in {{topic}}, including your work on {{paper}}, your reviews would help us keep the standard of the conference high.</p>
<p>Please let us know by replying to this email whether you would like to accept.</p>
<p>Kind regards,<br/>{{conferenceName}}</p>`,
    bodyText: `Dear {{name}},

We would like to invite you to serve on the programme committee of {{conferenceName}}.

Given your expertise in {{topic}}, including your work on {{paper}}, your reviews would help us keep the standard of the conference high.

Please let us know by replying to this email whether you would like to accept.

Kind regards,
{{conferenceName}}`,
    variables: ['name', 'topic', 'paper', 'conferenceName'],
  },
  {
    key: 'paper_submission_invitation',
    name: 'Paper Submission Invitation',
    subject: 'Invitation to submit a paper',
    bodyHtml: `<p>Dear {{name}},</p>
<p>We invite you to submit a paper to {{conferenceName}}.</p>
<p>Given your work in {{topic}}, including {{paper}}, we believe the community would benefit from your contribution.</p>
<p>Kind regards,<br/>{{conferenceName}}</p>`,
    bodyText: `Dear {{name}},

We invite you to submit a paper to {{conferenceName}}.

Given your work in {{topic}}, including {{paper}}, we believe the community would benefit from your contribution.

Kind regards,
{{conferenceName}}`,
    variables: ['name', 'topic', 'paper', 'conferenceName'],
  },
  {
    key: 'general_conference_outreach',
    name: 'General Conference Outreach',
    subject: 'Invitation to participate in our conference',
    bodyHtml: `<p>Dear {{name}},</p>
<p>We are writing to invite you to take part in {{conferenceName}}.</p>
<p>Your expertise in {{topic}}, as reflected in {{paper}}, would make you a valued participant.</p>
<p>Kind regards,<br/>{{conferenceName}}</p>`,
    bodyText: `Dear {{name}},

We are writing to invite you to take part in {{conferenceName}}.

Your expertise in {{topic}}, as reflected in {{paper}}, would make you a valued participant.

Kind regards,
{{conferenceName}}`,
    variables: ['name', 'topic', 'paper', 'conferenceName'],
  },
];
