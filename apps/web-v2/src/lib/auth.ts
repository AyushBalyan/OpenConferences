import { createAuthClient } from 'better-auth/react';
import { emailOTPClient, twoFactorClient } from 'better-auth/client/plugins';
import { apiBaseUrl } from './api';
import { forgetEverything } from './remembered';

/**
 * Sign-up, the emailed code and sign-in go straight to the API's own
 * sign-in service. The session is a cookie the API sets, so every other
 * request only has to send credentials.
 */
export const authClient = createAuthClient({
  baseURL: `${apiBaseUrl}/auth`,
  fetchOptions: {
    credentials: 'include',
    // Signing in, signing out and every other change to the account: what
    // screens remember may belong to someone else, so it is forgotten.
    customFetchImpl: (input, init) => {
      if ((init?.method ?? 'GET').toUpperCase() !== 'GET') forgetEverything();
      return fetch(input, init);
    },
  },
  plugins: [emailOTPClient(), twoFactorClient()],
});

/** The message to show for a failed sign-in step, in the product's own words. */
export function authProblem(
  error: { status?: number; message?: string } | null | undefined,
  fallback: string,
): string {
  if (!error) return fallback;
  if (error.status === 429) return 'Too many tries. Wait a minute, then try again.';
  return error.message && error.message.length < 160 ? error.message : fallback;
}
