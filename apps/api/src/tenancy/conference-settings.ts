import { resolveConferenceSettings, type ConferenceSettings } from '@openconferences/schemas';

type ConferenceWithSettings = { settings: unknown; reviewConfig?: unknown };

/**
 * The settings of a conference with defaults filled in.
 *
 * One value has an older home as well. "Minimum reviews" used to live in the
 * free-form review configuration, and conferences and tests that set it there
 * must keep working, so it is honoured when the setting itself has not been
 * changed. The fallback goes at cutover (docs/redesign/CUTOVER.md).
 */
export function conferenceSettingsOf(conference: ConferenceWithSettings): ConferenceSettings {
  const resolved = resolveConferenceSettings(conference.settings);
  if (resolved.overridden.includes('review.minimumReviews')) return resolved.settings;

  const legacy = legacyMinimumReviews(conference.reviewConfig);
  if (legacy === null) return resolved.settings;
  return { ...resolved.settings, 'review.minimumReviews': legacy };
}

function legacyMinimumReviews(reviewConfig: unknown): number | null {
  if (!reviewConfig || typeof reviewConfig !== 'object' || !('minimumReviews' in reviewConfig)) {
    return null;
  }
  const value = (reviewConfig as { minimumReviews?: unknown }).minimumReviews;
  return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : null;
}

/**
 * Extra days to pay the difference after a student rate is refused.
 *
 * The conference's own setting wins once it has been changed. Until then the
 * deployment-wide value is used, as it always was, so nothing moves for
 * existing conferences. The deployment value goes at cutover
 * (docs/redesign/CUTOVER.md).
 */
export function registrationGraceDays(
  conference: { settings: unknown },
  deploymentDefault: number,
): number {
  const resolved = resolveConferenceSettings(conference.settings);
  return resolved.overridden.includes('registration.graceDays')
    ? resolved.settings['registration.graceDays']
    : deploymentDefault;
}
