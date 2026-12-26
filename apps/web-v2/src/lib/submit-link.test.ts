import { describe, expect, it } from 'vitest';
import { formatDeadline, readSubmitLink } from './submit-link';

describe('public submission entry', () => {
  it('uses the conference day and offset even across midnight', () => {
    const instant = '2027-01-01T00:15:00Z';
    expect(formatDeadline(instant, 'America/New_York')).toMatch(/31 Dec 2026.*19:15 GMT-5/);
    expect(formatDeadline(instant, 'invalid')).toBe(formatDeadline(instant, 'UTC'));
    expect(formatDeadline(null, null)).toBeNull();
    expect(formatDeadline('bad', 'UTC')).toBeNull();
  });

  it('distinguishes a missing link from an outage', async () => {
    expect(await readSubmitLink('bad')).toEqual({ ok: false, reason: 'invalid' });
    expect(
      await readSubmitLink(
        '11111111-1111-4111-8111-111111111111',
        async () => new Response(null, { status: 503 }),
      ),
    ).toEqual({ ok: false, reason: 'unavailable' });
  });
});
