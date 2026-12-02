import { describe, expect, it } from 'vitest';
import { emailName, inUse, unknownVariables, wordings, type Template } from './templates';

const row = (over: Partial<Template>): Template =>
  ({
    id: 'id',
    organizationId: null,
    key: 'decision.notified',
    version: 1,
    isActive: true,
    subject: 'S',
    bodyHtml: '<p>B</p>',
    variables: [],
    ...over,
  }) as Template;

describe('email wording', () => {
  it('uses the newest active standard wording, not an old version', () => {
    const [wording] = wordings([
      row({ id: 'old', version: 3, isActive: false }),
      row({ id: 'new', version: 4 }),
    ]);
    expect(wording?.standard?.id).toBe('new');
    expect(wording?.own).toBeNull();
    expect(inUse(wording!)?.id).toBe('new');
  });

  it('prefers the organisation’s own active wording, whatever its version number', () => {
    const [wording] = wordings([
      row({ id: 'standard', version: 4 }),
      row({ id: 'mine', organizationId: 'org', version: 1 }),
      row({ id: 'mine-old', organizationId: 'org', version: 2, isActive: false }),
    ]);
    expect(inUse(wording!)?.id).toBe('mine');
  });

  it('falls back to the standard wording when the organisation’s is switched off', () => {
    const [wording] = wordings([
      row({ id: 'standard', version: 4 }),
      row({ id: 'mine', organizationId: 'org', isActive: false }),
    ]);
    expect(wording?.own).toBeNull();
    expect(inUse(wording!)?.id).toBe('standard');
  });

  it('names an email and finds names it cannot fill in', () => {
    expect(emailName('review.thank_you')).toBe('Review: thank you');
    expect(
      unknownVariables('Dear {{ authorName }}, {{paperTitel}}', ['authorName', 'paperTitle']),
    ).toEqual(['paperTitel']);
  });
});
