import { PLATFORM_NOTIFICATION_TEMPLATES } from './notification-templates.js';
import { renderEmailTemplate } from './email-render.js';
import { expect, it } from 'vitest';
import { withMailDisclaimer } from './mail-disclaimer.js';

it('omits an empty contact prompt in both formats', () => {
  for (const mode of ['text', 'html'] as const) {
    const line = 'This is a system generated mail. For any queries contact:';
    const result = withMailDisclaimer(line, mode, '');
    expect(result).toBe('This is a system generated mail.');
    expect(withMailDisclaimer(result, mode, '')).toBe(result);
  }
});

it('adds one footer inside the message body and refreshes stale addresses', () => {
  const html = withMailDisclaimer('<body>Receipt</body>', 'html', 'old@example.org');
  const result = withMailDisclaimer(html, 'html', 'new@example.org');
  expect(result).toContain('new@example.org</p></body>');
  expect(result).not.toContain('old@example.org');
  expect(result.match(/For any queries contact:/g)).toHaveLength(1);
});

it('repairs a submission receipt originally rendered without a contact', () => {
  const receipt = PLATFORM_NOTIFICATION_TEMPLATES.find(
    (row) => row.key === 'submission.confirmed',
  )!;
  for (const format of ['html', 'text'] as const) {
    const body = format === 'html' ? receipt.bodyHtml : receipt.bodyText;
    const rendered = renderEmailTemplate(
      body!,
      { conferenceName: 'Test Conference', contactEmail: '' },
      format,
    );
    const sent = withMailDisclaimer(rendered, format, 'office@example.org');
    expect(sent).toContain('For any queries contact: office@example.org');
    expect(sent.match(/For any queries contact:/g)).toHaveLength(1);
    expect(sent).toContain('Test Conference');
  }
});
