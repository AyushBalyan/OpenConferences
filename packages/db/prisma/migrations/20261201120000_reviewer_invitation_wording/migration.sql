-- Reviewer invitation wording (Phase 4 step 1, decision D20).
--
-- The invitation greets the person as "Dear {name}," when their name is
-- known and "Hello," when it is not, in place of "Dear Professor,". Its steps
-- describe the one-click acceptance, and the warning that the dashboard may
-- look empty goes.
--
-- Only the platform's own wording changes. An organisation that holds its own
-- copy of this email keeps it, as in 20261129210000_neutral_email_wording.
--
-- A live database takes its wording from the migrations, not from the code
-- file, so the new wording is written here. It is generated from
-- packages/db/src/notification-templates.ts; a test checks the two match.

UPDATE public.notification_templates
SET "isActive" = false, "updatedAt" = CURRENT_TIMESTAMP
WHERE "organizationId" IS NULL AND "conferenceId" IS NULL AND "key" = 'reviewer.invitation';

INSERT INTO public.notification_templates (
  "id", "organizationId", "conferenceId", "key", "version", "locale",
  "subject", "bodyHtml", "bodyText", "variables", "isActive", "enabled", "updatedAt"
)
VALUES (
  gen_random_uuid(), NULL, NULL, 'reviewer.invitation', 4, 'en',
  $tpl$Reviewer invitation for {{conferenceName}}$tpl$,
  $tpl$<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Reviewer invitation</title>
</head>
<body style="margin:0;padding:0;background:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f4f4f5;padding:32px 16px;">
<tr><td align="center">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background:#ffffff;border:1px solid #e4e4e7;border-radius:10px;">
<tr><td style="padding:22px 28px 0;">
<p style="margin:0;font-size:12px;line-height:1.4;letter-spacing:0.1em;text-transform:uppercase;font-weight:600;color:#71717a;">{{conferenceName}}</p>
</td></tr>
<tr><td style="padding:14px 28px 26px;">
<h1 style="margin:0 0 18px;font-size:21px;line-height:1.35;font-weight:600;color:#18181b;">Reviewer invitation</h1>
<p style="margin:0 0 16px;font-size:15px;line-height:1.65;color:#52525b;">{{greeting}}</p>
<p style="margin:0 0 16px;font-size:15px;line-height:1.65;color:#52525b;">You have been invited to serve as a reviewer for {{conferenceName}}. The organisers would value your expertise in evaluating submissions for this conference.</p>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:0 0 20px;background:#fafafa;border:1px solid #e4e4e7;border-radius:8px;">
<tr><td style="padding:18px 20px;">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0">
<tr><td style="padding:0 0 0;">
<p style="margin:0;font-size:11px;line-height:1.4;letter-spacing:0.08em;text-transform:uppercase;color:#71717a;">Expires</p>
<p style="margin:2px 0 0;font-size:15px;line-height:1.55;color:#18181b;">{{expiresAt}}</p>
</td></tr>
</table>
</td></tr>
</table>

<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:0 0 20px;background:#fafafa;border:1px solid #e4e4e7;border-radius:8px;">
<tr><td style="padding:18px 20px;">
<p style="margin:0 0 12px;font-size:11px;line-height:1.4;letter-spacing:0.08em;text-transform:uppercase;color:#71717a;">How to accept</p>
<p style="margin:0 0 0;font-size:15px;line-height:1.55;color:#18181b;"><span style="color:#71717a;">1.</span> Press “Accept invitation” below. It signs you in with this email address and accepts the invitation in one step.</p>
<p style="margin:10px 0 0;font-size:15px;line-height:1.55;color:#18181b;"><span style="color:#71717a;">2.</span> If you are new, you will be asked for your name. A password is optional.</p>
<p style="margin:10px 0 0;font-size:15px;line-height:1.55;color:#18181b;"><span style="color:#71717a;">3.</span> We will email you when a paper is assigned to you. Until then there is nothing you need to do.</p>
</td></tr>
</table>

<table role="presentation" cellspacing="0" cellpadding="0" style="margin:0 0 16px;">
<tr><td style="background:#18181b;border-radius:6px;">
<a href="{{signupUrl}}" style="display:inline-block;padding:13px 26px;font-size:15px;font-weight:600;color:#ffffff;text-decoration:none;">Accept invitation</a>
</td></tr>
</table>
<p style="margin:0 0 16px;font-size:13px;line-height:1.6;color:#71717a;word-break:break-all;">If the button does not work, paste this address into your browser:<br>{{signupUrl}}</p>

<p style="margin:0;font-size:15px;line-height:1.65;color:#52525b;">Regards,<br>{{conferenceName}}</p>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:4px 0 0;">
<tr><td style="padding:16px 0 0;border-top:1px solid #e4e4e7;">
<p style="margin:0;font-size:13px;line-height:1.6;color:#71717a;">To decline this invitation, open {{declineUrl}}. You will be asked to confirm; no login is needed.</p>
</td></tr>
</table>
</td></tr>
</table>
<p style="margin:20px 0 0;font-size:12px;line-height:1.6;color:#a1a1aa;text-align:center;">This message was sent by {{conferenceName}}.</p>
<p style="margin:8px 0 0;font-size:12px;line-height:1.6;color:#a1a1aa;text-align:center;">This is a system generated mail. For any queries contact: {{contactEmail}}</p>
</td></tr>
</table>
</body>
</html>$tpl$,
  $tpl${{conferenceName}}

Reviewer invitation

{{greeting}}

You have been invited to serve as a reviewer for {{conferenceName}}. The organisers would value your expertise in evaluating submissions for this conference.

Expires: {{expiresAt}}

How to accept
1. Press “Accept invitation” below. It signs you in with this email address and accepts the invitation in one step.
2. If you are new, you will be asked for your name. A password is optional.
3. We will email you when a paper is assigned to you. Until then there is nothing you need to do.

Accept invitation: {{signupUrl}}

Regards,
{{conferenceName}}

To decline this invitation, open {{declineUrl}}. You will be asked to confirm; no login is needed.

This message was sent by {{conferenceName}}.

This is a system generated mail. For any queries contact: {{contactEmail}}$tpl$,
  $tpl$["greeting","conferenceName","signupUrl","declineUrl","expiresAt","contactEmail"]$tpl$::jsonb,
  true, true, CURRENT_TIMESTAMP
);
