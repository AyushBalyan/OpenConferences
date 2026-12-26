import { describe, expect, it, vi } from 'vitest';
import type { Prisma } from '@prisma/client';
import {
  invoiceConferencePrefix,
  invoiceIssueDate,
  reserveRegistrationInvoiceNumber,
} from './invoice-number.js';

describe('conference invoice numbers', () => {
  it('uses the India calendar date across the UTC day boundary', () => {
    expect(invoiceIssueDate(new Date('2026-11-03T18:29:59Z'), 'Asia/Kolkata')).toBe('20261103');
    expect(invoiceIssueDate(new Date('2026-11-03T18:30:00Z'), 'Asia/Kolkata')).toBe('20261104');
  });
  it.each([
    ['EXCONF-2026', 'EXCONF'],
    ['EXCONF', 'EXCONF'],
    ['Conference Name 2026', 'Conference-Name'],
    ['  EXCONF / Computing  ', 'EXCONF-Computing'],
    ['', 'Conference'],
  ])('uses a filename-safe conference prefix for %s', (name, expected) => {
    expect(invoiceConferencePrefix(name)).toBe(expected);
  });
  it('counts the day in the organisation time zone', () => {
    const late = new Date('2026-11-03T20:00:00Z');
    expect(invoiceIssueDate(late, 'UTC')).toBe('20261103');
    expect(invoiceIssueDate(late, 'Asia/Tokyo')).toBe('20261104');
  });
  it('matches the requested format and binds the conference and daily counter', async () => {
    // The first query reads the organisation's time zone, the second takes the number.
    let lastNumber = 1n;
    const query = vi.fn(async (strings: TemplateStringsArray) =>
      strings.join('').includes('"timeZone"') ? [{ timeZone: 'Asia/Kolkata' }] : [{ lastNumber }],
    );
    const tx = { $queryRaw: query } as unknown as Pick<Prisma.TransactionClient, '$queryRaw'>;
    expect(
      await reserveRegistrationInvoiceNumber(tx, {
        organizationId: 'organization',
        conferenceId: 'conference',
        conferenceName: 'EXCONF-2026',
        issuedAt: new Date('2026-11-04T08:00:00Z'),
      }),
    ).toBe('EXCONF-202611040001');
    expect(query.mock.calls[1]!.slice(1)).toEqual(['organization', 'conference', '20261104']);
    expect((query.mock.calls[1]![0] as unknown as string[]).join('')).toContain(
      'ON CONFLICT ("conferenceId", "issueDate") DO UPDATE',
    );
    lastNumber = 42n;
    expect(
      await reserveRegistrationInvoiceNumber(tx, {
        organizationId: 'organization',
        conferenceId: 'conference',
        conferenceName: 'EXCONF-2026',
        issuedAt: new Date('2026-11-04T08:00:00Z'),
      }),
    ).toBe('EXCONF-202611040042');
  });
  it('fails clearly rather than generating a duplicate or overflowing the four digits', async () => {
    const tx = { $queryRaw: vi.fn().mockResolvedValue([]) } as unknown as Pick<
      Prisma.TransactionClient,
      '$queryRaw'
    >;
    await expect(
      reserveRegistrationInvoiceNumber(tx, {
        organizationId: 'organization',
        conferenceId: 'conference',
        conferenceName: 'EXCONF',
        issuedAt: new Date('2026-11-04T08:00:00Z'),
      }),
    ).rejects.toThrow('Daily invoice sequence exhausted');
  });
});
