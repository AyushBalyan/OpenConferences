INSERT INTO "notification_templates"
  ("id", "organizationId", "key", "version", "locale", "subject", "bodyHtml", "bodyText", "variables", "isActive", "createdAt", "updatedAt")
SELECT gen_random_uuid(), NULL, 'reviewer.welcome', 1, 'en',
  $tpl$Thank you for joining {{conferenceName}} as a reviewer$tpl$,
  $tpl$<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Welcome to the review team</title>
</head>
<body style="margin:0;padding:0;background:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f4f4f5;padding:32px 16px;">
<tr><td align="center">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background:#ffffff;border:1px solid #e4e4e7;border-radius:10px;">
<tr><td style="padding:22px 28px 0;">
<p style="margin:0;font-size:12px;line-height:1.4;letter-spacing:0.1em;text-transform:uppercase;font-weight:600;color:#71717a;">{{conferenceName}}</p>
</td></tr>
<tr><td style="padding:14px 28px 26px;">
<h1 style="margin:0 0 18px;font-size:21px;line-height:1.35;font-weight:600;color:#18181b;">Welcome to the review team</h1>
<p style="margin:0 0 16px;font-size:15px;line-height:1.65;color:#52525b;">Dear {{reviewerName}},</p>
<p style="margin:0 0 16px;font-size:15px;line-height:1.65;color:#52525b;">Thank you for accepting our invitation to review for {{conferenceName}}. We appreciate your time and expertise.</p>
<p style="margin:0 0 16px;font-size:15px;line-height:1.65;color:#52525b;">Paper assignments will follow. We’ll email you whenever a new paper is ready for your review.</p>




<table role="presentation" cellspacing="0" cellpadding="0" style="margin:0 0 16px;">
<tr><td style="background:#18181b;border-radius:6px;">
<a href="{{dashboardUrl}}" style="display:inline-block;padding:13px 26px;font-size:15px;font-weight:600;color:#ffffff;text-decoration:none;">Go to reviewer dashboard</a>
</td></tr>
</table>
<p style="margin:0 0 16px;font-size:13px;line-height:1.6;color:#71717a;word-break:break-all;">If the button does not work, paste this address into your browser:<br>{{dashboardUrl}}</p>

<p style="margin:0;font-size:15px;line-height:1.65;color:#52525b;">Regards,<br>{{conferenceName}}</p>

</td></tr>
</table>
<p style="margin:20px 0 0;font-size:12px;line-height:1.6;color:#a1a1aa;text-align:center;">This message was sent by {{conferenceName}}.</p>
<p style="margin:8px 0 0;font-size:12px;line-height:1.6;color:#a1a1aa;text-align:center;">This is a system generated mail. For any queries contact: {{contactEmail}}</p>
</td></tr>
</table>
</body>
</html>$tpl$,
  $tpl${{conferenceName}}

Welcome to the review team

Dear {{reviewerName}},

Thank you for accepting our invitation to review for {{conferenceName}}. We appreciate your time and expertise.

Paper assignments will follow. We’ll email you whenever a new paper is ready for your review.

Go to reviewer dashboard: {{dashboardUrl}}

Regards,
{{conferenceName}}

This message was sent by {{conferenceName}}.

This is a system generated mail. For any queries contact: {{contactEmail}}$tpl$,
  $tpl$["reviewerName","conferenceName","dashboardUrl","contactEmail"]$tpl$::jsonb, true, now(), now()
WHERE NOT EXISTS (
  SELECT 1 FROM "notification_templates"
  WHERE "organizationId" IS NULL AND "key" = 'reviewer.welcome' AND "locale" = 'en'
);
