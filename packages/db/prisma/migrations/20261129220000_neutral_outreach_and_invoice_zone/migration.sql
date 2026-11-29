-- Neutral outreach wording and the invoice time zone (Phase 2, step 10b).

-- 1. Outreach templates. The platform's committee invitation was written for
--    one conference, with its name, website and address. Existing
--    organisations keep the outreach wording they have today as their own
--    copy; the platform wording becomes neutral, as version 2. Campaigns
--    already created hold their own text and do not change.
INSERT INTO public.outreach_templates (
  "id", "organizationId", "conferenceId", "key", "name", "version",
  "subject", "bodyHtml", "bodyText", "variables", "isActive", "updatedAt"
)
SELECT gen_random_uuid(), o.id, NULL, t."key", t."name", t."version",
       t."subject", t."bodyHtml", t."bodyText", t."variables", true, CURRENT_TIMESTAMP
FROM public.organizations o
CROSS JOIN public.outreach_templates t
WHERE t."organizationId" IS NULL AND t."conferenceId" IS NULL AND t."isActive"
  AND NOT EXISTS (
    SELECT 1 FROM public.outreach_templates own
    WHERE own."organizationId" = o.id AND own."conferenceId" IS NULL
      AND own."key" = t."key" AND own."isActive"
  );

UPDATE public.outreach_templates
SET "isActive" = false, "updatedAt" = CURRENT_TIMESTAMP
WHERE "organizationId" IS NULL AND "conferenceId" IS NULL;

INSERT INTO public.outreach_templates (
  "id", "organizationId", "conferenceId", "key", "name", "version",
  "subject", "bodyHtml", "bodyText", "variables", "isActive", "updatedAt"
)
SELECT gen_random_uuid(), NULL, NULL, v.key, v.name, 2,
       v.subject, v.body_html, v.body_text, v.variables, true, CURRENT_TIMESTAMP
FROM (VALUES
  ($tpl$tpc_invitation$tpl$, $tpl$Committee invitation$tpl$, $tpl$Invitation to join the programme committee of {{conferenceName}}$tpl$, $tpl$<p>Dear {{name}},</p>
<p>We would like to invite you to serve on the programme committee of {{conferenceName}}.</p>
<p>Given your expertise in {{topic}}, including your work on {{paper}}, your reviews would help us keep the standard of the conference high.</p>
<p>Please let us know by replying to this email whether you would like to accept.</p>
<p>Kind regards,<br/>{{conferenceName}}</p>$tpl$, $tpl$Dear {{name}},

We would like to invite you to serve on the programme committee of {{conferenceName}}.

Given your expertise in {{topic}}, including your work on {{paper}}, your reviews would help us keep the standard of the conference high.

Please let us know by replying to this email whether you would like to accept.

Kind regards,
{{conferenceName}}$tpl$, $tpl$["name","topic","paper","conferenceName"]$tpl$::jsonb),
  ($tpl$paper_submission_invitation$tpl$, $tpl$Paper Submission Invitation$tpl$, $tpl$Invitation to submit a paper$tpl$, $tpl$<p>Dear {{name}},</p>
<p>We invite you to submit a paper to {{conferenceName}}.</p>
<p>Given your work in {{topic}}, including {{paper}}, we believe the community would benefit from your contribution.</p>
<p>Kind regards,<br/>{{conferenceName}}</p>$tpl$, $tpl$Dear {{name}},

We invite you to submit a paper to {{conferenceName}}.

Given your work in {{topic}}, including {{paper}}, we believe the community would benefit from your contribution.

Kind regards,
{{conferenceName}}$tpl$, $tpl$["name","topic","paper","conferenceName"]$tpl$::jsonb),
  ($tpl$general_conference_outreach$tpl$, $tpl$General Conference Outreach$tpl$, $tpl$Invitation to participate in our conference$tpl$, $tpl$<p>Dear {{name}},</p>
<p>We are writing to invite you to take part in {{conferenceName}}.</p>
<p>Your expertise in {{topic}}, as reflected in {{paper}}, would make you a valued participant.</p>
<p>Kind regards,<br/>{{conferenceName}}</p>$tpl$, $tpl$Dear {{name}},

We are writing to invite you to take part in {{conferenceName}}.

Your expertise in {{topic}}, as reflected in {{paper}}, would make you a valued participant.

Kind regards,
{{conferenceName}}$tpl$, $tpl$["name","topic","paper","conferenceName"]$tpl$::jsonb)
) AS v(key, name, subject, body_html, body_text, variables);

-- 2. Invoice numbers count days in the issuing organisation's time zone
--    instead of one fixed in code. An organisation that has issued invoices
--    keeps the time zone its invoices were numbered in. Its conferences are
--    pinned to UTC, which is what their emails already show, so that only
--    the invoices follow the organisation's time zone.
--    (Like decision D17 point 5, this migration names the value that existing
--    data was produced with.)
UPDATE public.conferences c
SET "timeZone" = 'UTC'
WHERE c."timeZone" IS NULL
  AND c."organizationId" IN (
    SELECT o.id FROM public.organizations o
    WHERE o."timeZone" = 'UTC'
      AND EXISTS (SELECT 1 FROM public.invoice_daily_counters i WHERE i."organizationId" = o.id)
  );

UPDATE public.organizations o
SET "timeZone" = 'Asia/Kolkata'
WHERE o."timeZone" = 'UTC'
  AND EXISTS (SELECT 1 FROM public.invoice_daily_counters i WHERE i."organizationId" = o.id);
