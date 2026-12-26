import type { Metadata } from 'next';
import { ConferenceLanding } from '@/shell/conference-shell';

export const metadata: Metadata = { title: 'Overview' };

/**
 * A conference's own address. For the people who run reviews it is their
 * Overview; everyone else is forwarded to their first screen.
 */
export default function ConferencePage() {
  return <ConferenceLanding />;
}
