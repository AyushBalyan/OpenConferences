import { describe, expect, it } from 'vitest';
import { conferenceSettingsOf } from './conference-settings';

describe('conferenceSettingsOf', () => {
  it('gives the defaults when nothing is stored', () => {
    const settings = conferenceSettingsOf({ settings: {}, reviewConfig: {} });
    expect(settings['review.minimumReviews']).toBe(1);
    expect(settings['submission.maxPapersPerCorrespondingAuthor']).toBeNull();
  });

  it('honours minimum reviews kept in the old review configuration', () => {
    const settings = conferenceSettingsOf({ settings: {}, reviewConfig: { minimumReviews: 3 } });
    expect(settings['review.minimumReviews']).toBe(3);
  });

  it('prefers the setting over the old review configuration once it has been changed', () => {
    const settings = conferenceSettingsOf({
      settings: { 'review.minimumReviews': 2 },
      reviewConfig: { minimumReviews: 3 },
    });
    expect(settings['review.minimumReviews']).toBe(2);
  });

  it.each([
    [{ minimumReviews: 0 }],
    [{ minimumReviews: 'two' }],
    [{ minimumReviews: 1.5 }],
    [null],
  ])('ignores an old value that is not a positive whole number: %j', (reviewConfig) => {
    const settings = conferenceSettingsOf({ settings: {}, reviewConfig });
    expect(settings['review.minimumReviews']).toBe(1);
  });
});
