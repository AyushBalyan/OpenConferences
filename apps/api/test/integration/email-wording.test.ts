import { describe, expect, it } from 'vitest';
import { PLATFORM_NOTIFICATION_TEMPLATES, prisma } from '@openconferences/db';

/**
 * A live database takes its email wording from the migrations, not from the
 * code file. The two must say the same thing.
 */
describe('Platform email wording', () => {
  it('is the same in the migrated database as in the code', async () => {
    const rows = await prisma.notificationTemplate.findMany({
      where: { organizationId: null, conferenceId: null, isActive: true },
    });
    const stored = new Map(rows.map((row) => [row.key, row]));

    for (const template of PLATFORM_NOTIFICATION_TEMPLATES) {
      const row = stored.get(template.key);
      expect(row, template.key).toBeTruthy();
      expect(row?.subject, template.key).toBe(template.subject);
      expect(row?.bodyHtml, template.key).toBe(template.bodyHtml);
      expect(row?.bodyText, template.key).toBe(template.bodyText);
    }
    expect(rows).toHaveLength(PLATFORM_NOTIFICATION_TEMPLATES.length);
  });
});
