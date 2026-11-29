import { describe, expect, it } from 'vitest';
import { leadDays } from './reminder-sweep.js';

describe('reminder lead time', () => {
  it('is three days when the conference has not changed it', () => {
    expect(leadDays({})).toBe(3);
    expect(leadDays({ settings: {} })).toBe(3);
    expect(leadDays({ settings: null })).toBe(3);
  });

  it('follows the conference setting', () => {
    expect(leadDays({ settings: { 'reminders.leadDays': 7 } })).toBe(7);
  });

  it('falls back to three days when the stored value is not valid', () => {
    expect(leadDays({ settings: { 'reminders.leadDays': 0 } })).toBe(3);
    expect(leadDays({ settings: { 'reminders.leadDays': 'soon' } })).toBe(3);
  });
});
