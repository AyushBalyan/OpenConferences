import { describe, expect, it } from 'vitest';
import { conferenceSettingsOf, registrationGraceDays } from './conference-settings';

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

describe('registrationGraceDays', () => {
  it('uses the deployment value while the conference has not set its own', () => {
    expect(registrationGraceDays({ settings: {} }, 10)).toBe(10);
    expect(registrationGraceDays({ settings: null }, 7)).toBe(7);
  });

  it('uses the conference setting once it has been changed, even to zero', () => {
    expect(registrationGraceDays({ settings: { 'registration.graceDays': 14 } }, 10)).toBe(14);
    expect(registrationGraceDays({ settings: { 'registration.graceDays': 0 } }, 10)).toBe(0);
  });

  it('ignores a stored value that is not valid', () => {
    expect(registrationGraceDays({ settings: { 'registration.graceDays': -1 } }, 10)).toBe(10);
  });
});
