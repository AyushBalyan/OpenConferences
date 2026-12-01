-- Two new emails for the reviewer assignment workspace (decision D21).
--
-- assignment.batch_notified: one email to a reviewer who is given several
-- papers at once, listing them, in place of one email per paper.
-- assignment.released: tells a reviewer they were taken off a paper. Until
-- now nothing was sent, so a released reviewer could keep working on it.
--
-- Both are new platform emails. No organisation has a copy of either, so every
-- organisation sends this wording until it writes its own.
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
  ($tpl$assignment.batch_notified$tpl$,
   $tpl$Review requests for {{conferenceName}}$tpl$,
   $tpl$<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Review requests</title>
</head>
<body style="margin:0;padding:0;background:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f4f4f5;padding:32px 16px;">
<tr><td align="center">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background:#ffffff;border:1px solid #e4e4e7;border-radius:10px;">
<tr><td style="padding:22px 28px 0;">
<p style="margin:0;font-size:12px;line-height:1.4;letter-spacing:0.1em;text-transform:uppercase;font-weight:600;color:#71717a;">{{conferenceName}}</p>
</td></tr>
<tr><td style="padding:14px 28px 26px;">
<h1 style="margin:0 0 18px;font-size:21px;line-height:1.35;font-weight:600;color:#18181b;">Review requests</h1>
<p style="margin:0 0 16px;font-size:15px;line-height:1.65;color:#52525b;">Dear {{reviewerName}},</p>
<p style="margin:0 0 16px;font-size:15px;line-height:1.65;color:#52525b;">Thank you for reviewing for {{conferenceName}}. We would be grateful if you could review these papers. Each has its own date.</p>
<p style="margin:0 0 16px;font-size:15px;line-height:1.65;color:#52525b;">{{paperItems}}</p>

<p style="margin:0 0 16px;font-size:15px;line-height:1.65;color:#52525b;">These manuscripts are confidential and are shared with you only for review. Please do not copy, forward, or discuss them with anyone outside the review, and do not use their unpublished ideas in your own work.</p>
<p style="margin:0 0 16px;font-size:15px;line-height:1.65;color:#52525b;">If you cannot review one of them, you can decline it with a reason from your list of reviews.</p>


<table role="presentation" cellspacing="0" cellpadding="0" style="margin:0 0 16px;">
<tr><td style="background:#18181b;border-radius:6px;">
<a href="{{reviewUrl}}" style="display:inline-block;padding:13px 26px;font-size:15px;font-weight:600;color:#ffffff;text-decoration:none;">Open your reviews</a>
</td></tr>
</table>
<p style="margin:0 0 16px;font-size:13px;line-height:1.6;color:#71717a;word-break:break-all;">If the button does not work, paste this address into your browser:<br>{{reviewUrl}}</p>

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

Review requests

Dear {{reviewerName}},

Thank you for reviewing for {{conferenceName}}. We would be grateful if you could review these papers. Each has its own date.

{{paperItems}}

These manuscripts are confidential and are shared with you only for review. Please do not copy, forward, or discuss them with anyone outside the review, and do not use their unpublished ideas in your own work.

If you cannot review one of them, you can decline it with a reason from your list of reviews.

Open your reviews: {{reviewUrl}}

Regards,
{{conferenceName}}

This message was sent by {{conferenceName}}.

This is a system generated mail. For any queries contact: {{contactEmail}}$tpl$,
   $tpl$["reviewerName","conferenceName","paperItems","reviewUrl","contactEmail"]$tpl$::jsonb),
  ($tpl$assignment.released$tpl$,
   $tpl$You no longer need to review: {{paperTitle}}$tpl$,
   $tpl$<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>A review is no longer needed</title>
</head>
<body style="margin:0;padding:0;background:#f4f4f5;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f4f4f5;padding:32px 16px;">
<tr><td align="center">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:600px;background:#ffffff;border:1px solid #e4e4e7;border-radius:10px;">
<tr><td style="padding:22px 28px 0;">
<p style="margin:0;font-size:12px;line-height:1.4;letter-spacing:0.1em;text-transform:uppercase;font-weight:600;color:#71717a;">{{conferenceName}}</p>
</td></tr>
<tr><td style="padding:14px 28px 26px;">
<h1 style="margin:0 0 18px;font-size:21px;line-height:1.35;font-weight:600;color:#18181b;">A review is no longer needed</h1>
<p style="margin:0 0 16px;font-size:15px;line-height:1.65;color:#52525b;">Dear {{reviewerName}},</p>
<p style="margin:0 0 16px;font-size:15px;line-height:1.65;color:#52525b;">The organisers of {{conferenceName}} have taken you off the paper below, so you no longer need to review it. Any draft you saved is kept but will not be used.</p>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:0 0 20px;background:#fafafa;border:1px solid #e4e4e7;border-radius:8px;">
<tr><td style="padding:18px 20px;">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0">
<tr><td style="padding:0 0 0;">
<p style="margin:0;font-size:11px;line-height:1.4;letter-spacing:0.08em;text-transform:uppercase;color:#71717a;">Paper</p>
<p style="margin:2px 0 0;font-size:15px;line-height:1.55;color:#18181b;">{{paperTitle}}</p>
</td></tr>
</table>
</td></tr>
</table>
<p style="margin:0 0 16px;font-size:15px;line-height:1.65;color:#52525b;">Thank you for the time you gave to it.</p>


<table role="presentation" cellspacing="0" cellpadding="0" style="margin:0 0 16px;">
<tr><td style="background:#18181b;border-radius:6px;">
<a href="{{reviewUrl}}" style="display:inline-block;padding:13px 26px;font-size:15px;font-weight:600;color:#ffffff;text-decoration:none;">Open your reviews</a>
</td></tr>
</table>
<p style="margin:0 0 16px;font-size:13px;line-height:1.6;color:#71717a;word-break:break-all;">If the button does not work, paste this address into your browser:<br>{{reviewUrl}}</p>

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

A review is no longer needed

Dear {{reviewerName}},

The organisers of {{conferenceName}} have taken you off the paper below, so you no longer need to review it. Any draft you saved is kept but will not be used.

Paper: {{paperTitle}}

Thank you for the time you gave to it.

Open your reviews: {{reviewUrl}}

Regards,
{{conferenceName}}

This message was sent by {{conferenceName}}.

This is a system generated mail. For any queries contact: {{contactEmail}}$tpl$,
   $tpl$["reviewerName","conferenceName","paperTitle","reviewUrl","contactEmail"]$tpl$::jsonb)
) AS v(key, subject, body_html, body_text, variables);
