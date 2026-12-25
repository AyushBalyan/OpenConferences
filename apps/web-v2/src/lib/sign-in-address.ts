/** Sign-in for someone who was on their way to `path`; they are returned there afterwards. */
export function signInAddress(path: string): string {
  return `/account/sign-in?next=${encodeURIComponent(path)}`;
}
