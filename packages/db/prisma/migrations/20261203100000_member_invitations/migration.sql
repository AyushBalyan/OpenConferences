-- An invitation can now give roles other than reviewer, so that an organiser
-- can add a chair or an organiser who has no account yet. Every invitation
-- that exists gives the reviewer role, as before.
ALTER TABLE public.reviewer_invitations
  ADD COLUMN "roles" public."RoleKind"[] NOT NULL DEFAULT ARRAY['REVIEWER']::public."RoleKind"[];

-- The email for such an invitation. A new platform email: no organisation has
-- a copy, so every organisation sends this wording until it writes its own.
-- Generated from packages/db/src/notification-templates.ts; a test checks the
-- two match.
INSERT INTO public.notification_templates (
  "id", "organizationId", "conferenceId", "key", "version", "locale",
  "subject", "bodyHtml", "bodyText", "variables", "isActive", "enabled", "updatedAt"
)
SELECT gen_random_uuid(), NULL, NULL, v.key, 4, 'en',
       v.subject, v.body_html, v.body_text, v.variables, true, true, CURRENT_TIMESTAMP
FROM (VALUES
  ($tpl$member.invitation$tpl$,
   $tpl$Invitation to help run {{conferenceName}}$tpl$,
   $tpl$<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Invitation</title>
</head>
<body style="margin:0;padding:0;background:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f4f4f5;padding:32px 16px;">
<tr><td align="center">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background:#ffffff;border:1px solid #e4e4e7;border-radius:10px;">
<tr><td style="padding:22px 28px 0;">
<p style="margin:0;font-size:12px;line-height:1.4;letter-spacing:0.1em;text-transform:uppercase;font-weight:600;color:#71717a;">{{conferenceName}}</p>
</td></tr>
<tr><td style="padding:14px 28px 26px;">
<h1 style="margin:0 0 18px;font-size:21px;line-height:1.35;font-weight:600;color:#18181b;">Invitation</h1>
<p style="margin:0 0 16px;font-size:15px;line-height:1.65;color:#52525b;">{{greeting}}</p>
<p style="margin:0 0 16px;font-size:15px;line-height:1.65;color:#52525b;">You have been invited to join {{conferenceName}} as {{roleWords}}.</p>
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
<p style="margin:10px 0 0;font-size:15px;line-height:1.55;color:#18181b;"><span style="color:#71717a;">3.</span> Running a conference needs a sign-in code by email each time you sign in. You will be asked to switch that on.</p>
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

Invitation

{{greeting}}

You have been invited to join {{conferenceName}} as {{roleWords}}.

Expires: {{expiresAt}}

How to accept
1. Press “Accept invitation” below. It signs you in with this email address and accepts the invitation in one step.
2. If you are new, you will be asked for your name. A password is optional.
3. Running a conference needs a sign-in code by email each time you sign in. You will be asked to switch that on.

Accept invitation: {{signupUrl}}

Regards,
{{conferenceName}}

To decline this invitation, open {{declineUrl}}. You will be asked to confirm; no login is needed.

This message was sent by {{conferenceName}}.

This is a system generated mail. For any queries contact: {{contactEmail}}$tpl$,
   $tpl$["greeting","conferenceName","roleWords","signupUrl","declineUrl","expiresAt","contactEmail"]$tpl$::jsonb)
) AS v(key, subject, body_html, body_text, variables);
