import { ScreenLoading } from '@/shell/screen-loading';

/**
 * Shown while a screen in the conference is being fetched, in place of the one
 * being left. Without it the old screen stays up for as long as the request
 * takes, and a pressed link looks as if it did nothing.
 */
export default function Loading() {
  return <ScreenLoading />;
}
