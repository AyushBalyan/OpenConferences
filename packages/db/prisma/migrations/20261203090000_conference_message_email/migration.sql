-- A new email: a message written by the people running a conference to its
-- authors or its reviewers (decision D22). The subject and the body are the
-- sender's own words.
--
-- It is a new platform email. No organisation has a copy, so every
-- organisation sends this layout until it writes its own.
--
-- A live database takes its wording from the migrations, not from the code
-- file. This is generated from packages/db/src/notification-templates.ts; a
-- test checks the two match.

INSERT INTO public.notification_templates (
  "id", "organizationId", "conferenceId", "key", "version", "locale",
  "subject", "bodyHtml", "bodyText", "variables", "isActive", "enabled", "updatedAt"
)
SELECT gen_random_uuid(), NULL, NULL, v.key, 4, 'en',
       v.subject, v.body_html, v.body_text, v.variables, true, true, CURRENT_TIMESTAMP
FROM (VALUES
  ($tpl$conference.message$tpl$,
   $tpl${{messageSubject}}$tpl$,
   $tpl$<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>{{messageSubject}}</title>
</head>
<body style="margin:0;padding:0;background:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f4f4f5;padding:32px 16px;">
<tr><td align="center">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background:#ffffff;border:1px solid #e4e4e7;border-radius:10px;">
<tr><td style="padding:22px 28px 0;">
<p style="margin:0;font-size:12px;line-height:1.4;letter-spacing:0.1em;text-transform:uppercase;font-weight:600;color:#71717a;">{{conferenceName}}</p>
</td></tr>
<tr><td style="padding:14px 28px 26px;">
<h1 style="margin:0 0 18px;font-size:21px;line-height:1.35;font-weight:600;color:#18181b;">{{messageSubject}}</h1>
<p style="margin:0 0 16px;font-size:15px;line-height:1.65;color:#52525b;">Dear {{recipientName}},</p>
<p style="margin:0 0 16px;font-size:15px;line-height:1.65;color:#52525b;"><span style="white-space:pre-line;">{{messageBody}}</span></p>






<p style="margin:0;font-size:15px;line-height:1.65;color:#52525b;">Regards,<br>{{senderName}}<br>{{conferenceName}}</p>

</td></tr>
</table>
<p style="margin:20px 0 0;font-size:12px;line-height:1.6;color:#a1a1aa;text-align:center;">This message was sent by {{conferenceName}}.</p>
<p style="margin:8px 0 0;font-size:12px;line-height:1.6;color:#a1a1aa;text-align:center;">This is a system generated mail. For any queries contact: {{contactEmail}}</p>
</td></tr>
</table>
</body>
</html>$tpl$,
   $tpl${{conferenceName}}

{{messageSubject}}

Dear {{recipientName}},

{{messageBody}}

Regards,
{{senderName}}
{{conferenceName}}

This message was sent by {{conferenceName}}.

This is a system generated mail. For any queries contact: {{contactEmail}}$tpl$,
   $tpl$["messageSubject","recipientName","messageBody","senderName","conferenceName","contactEmail"]$tpl$::jsonb)
) AS v(key, subject, body_html, body_text, variables);
