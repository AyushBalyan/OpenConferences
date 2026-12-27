import { it, expect, vi, beforeEach } from 'vitest';
const fixture = vi.hoisted(() => ({
  query: vi.fn().mockResolvedValue([{ closed: false }]),
  send: vi.fn(),
  update: vi.fn().mockResolvedValue({}),
}));
vi.mock('./mailer.js', () => ({ createMailerAdapter: () => ({ send: fixture.send }) }));
vi.mock('@openconferences/config/env', () => ({
  getConfig: () => ({
    auth: { secret: 'synthetic-worker-mail-secret-1234567890123456' },
    mail: { contactEmail: 'help@example.test' },
  }),
}));
vi.mock('@openconferences/db', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@openconferences/db')>()),
  withTenantContext: (_context: unknown, callback: (tx: unknown) => unknown) =>
    callback({
      $queryRaw: fixture.query,
      notificationLog: { updateMany: fixture.update, update: fixture.update },
    }),
}));
import { sealInvitationMail } from '@openconferences/db';
import { processNotificationJob } from './notification.js';
const secret = 'synthetic-worker-mail-secret-1234567890123456';
const html = '<a href="https://example.test/accept?token=synthetic-secret">Accept</a>';
const payload = {
  logId: '10000000-0000-4000-8000-000000000001',
  to: 'researcher@example.test',
  subject: 'Invitation',
  html: sealInvitationMail(html, secret),
  text: sealInvitationMail('synthetic-secret', secret),
};
beforeEach(() => {
  fixture.send.mockReset();
  fixture.update.mockClear();
});
it('decrypts protected invitation bodies only for mail delivery and records successful delivery', async () => {
  fixture.send.mockResolvedValue({ providerMessageId: 'synthetic' });
  await processNotificationJob(payload);
  expect(fixture.send.mock.calls[0]![0].html).toContain(html);
  expect(fixture.send.mock.calls[0]![0].text).toContain('synthetic-secret');
  expect(fixture.update).toHaveBeenCalledWith(
    expect.objectContaining({ data: expect.objectContaining({ status: 'SENT' }) }),
  );
});
it('keeps invitation credentials out of persisted and thrown provider errors', async () => {
  fixture.send.mockRejectedValue(new Error('Provider echoed synthetic-secret'));
  await expect(processNotificationJob(payload)).rejects.toThrow(
    /^Invitation email delivery failed$/,
  );
  expect(fixture.update).toHaveBeenCalledWith(
    expect.objectContaining({
      data: { status: 'FAILED', error: 'Invitation email delivery failed' },
    }),
  );
});
it('continues delivering legacy plaintext queued messages', async () => {
  fixture.send.mockResolvedValue({});
  await processNotificationJob({ ...payload, html, text: undefined });
  expect(fixture.send.mock.calls[0]![0].html).toContain(html);
});

it('suppresses an invitation queued before conference closure', async () => {
  fixture.query.mockResolvedValueOnce([{ closed: true }]);
  await processNotificationJob(payload);
  expect(fixture.send).not.toHaveBeenCalled();
  expect(fixture.update).toHaveBeenCalledWith(
    expect.objectContaining({ data: expect.objectContaining({ status: 'FAILED' }) }),
  );
});

it('uses the current conference name for each job, even with an older queued sender', async () => {
  fixture.send.mockResolvedValue({});
  for (const conferenceName of ['ICAMCDS 2026', 'River Data 2027']) {
    fixture.query.mockResolvedValueOnce([{ closed: false, conferenceName }]);
    await processNotificationJob({ ...payload, fromName: 'Old organisation' });
    expect(fixture.send).toHaveBeenLastCalledWith(
      expect.objectContaining({ fromName: conferenceName }),
    );
  }
});

it('uses FresiCMT for account mail and preserves explicit organisation senders', async () => {
  fixture.send.mockResolvedValue({});
  await processNotificationJob(payload);
  expect(fixture.send).toHaveBeenLastCalledWith(expect.objectContaining({ fromName: 'FresiCMT' }));
  await processNotificationJob({ ...payload, fromName: 'Research Society' });
  expect(fixture.send).toHaveBeenLastCalledWith(
    expect.objectContaining({ fromName: 'Research Society' }),
  );
});

it('keeps conference display names on one line', async () => {
  fixture.query.mockResolvedValueOnce([{ closed: false, conferenceName: 'Data\r\nForum' }]);
  fixture.send.mockResolvedValue({});
  await processNotificationJob(payload);
  expect(fixture.send).toHaveBeenCalledWith(expect.objectContaining({ fromName: 'Data Forum' }));
});

it('resolves the conference footer and Reply-To again for queued messages and resends', async () => {
  fixture.send.mockResolvedValue({});
  const lead = 'This is a system generated mail. For any queries contact:';
  for (const contactEmail of ['office@example.org', 'committee@example.com']) {
    fixture.query.mockResolvedValueOnce([
      { closed: false, conferenceName: 'Research', contactEmail },
    ]);
    await processNotificationJob({
      ...payload,
      html: `<p>${lead} </p>`,
      text: `${lead} old@example.net`,
      replyTo: 'old@example.net',
    });
    expect(fixture.send).toHaveBeenLastCalledWith(
      expect.objectContaining({
        html: `<p>${lead} ${contactEmail}</p>`,
        text: `${lead} ${contactEmail}`,
        replyTo: contactEmail,
      }),
    );
  }
});

it('uses the deployment contact for a conference without a profile contact', async () => {
  fixture.send.mockResolvedValue({});
  fixture.query.mockResolvedValueOnce([
    { closed: false, conferenceName: 'Research', contactEmail: null },
  ]);
  await processNotificationJob(payload);
  expect(fixture.send).toHaveBeenCalledWith(
    expect.objectContaining({
      replyTo: 'help@example.test',
      html: expect.stringContaining('help@example.test'),
    }),
  );
});
