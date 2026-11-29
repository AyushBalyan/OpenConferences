import { describe, expect, it } from 'vitest';
import { formatEmailDate, renderEmailTemplate } from './email-render.js';

const date = new Date('2027-03-01T18:30:00.000Z');

describe('dates in emails', () => {
  it('reads exactly as before without a time zone or language', () => {
    expect(formatEmailDate(date)).toBe('March 1, 2027 at 6:30 PM UTC');
    expect(formatEmailDate(date, { timeZone: 'UTC', locale: 'en' })).toBe(
      'March 1, 2027 at 6:30 PM UTC',
    );
  });

  it('follows the conference time zone and language', () => {
    expect(formatEmailDate(date, { timeZone: 'Asia/Tokyo', locale: 'en' })).toContain(
      'March 2, 2027',
    );
    expect(formatEmailDate(date, { timeZone: 'Europe/Berlin', locale: 'de' })).toContain('März');
  });

  it('falls back to UTC rather than failing on a time zone it does not know', () => {
    expect(formatEmailDate(date, { timeZone: 'Not/AZone' })).toBe('March 1, 2027 at 6:30 PM UTC');
  });

  it('applies to every date filled into a template', () => {
    const rendered = renderEmailTemplate('Due {{dueAt}}', { dueAt: date.toISOString() }, 'text', {
      timeZone: 'America/New_York',
    });
    expect(rendered).toContain('1:30 PM EST');
  });
});
