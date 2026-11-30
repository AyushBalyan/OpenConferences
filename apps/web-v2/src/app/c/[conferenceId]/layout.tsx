import type { ReactNode } from 'react';
import { ConferenceShell } from '@/shell/conference-shell';

/** Every screen inside a conference sits in the same frame: top bar, menu, then the screen. */
export default async function ConferenceLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ conferenceId: string }>;
}) {
  const { conferenceId } = await params;
  return <ConferenceShell conferenceId={conferenceId}>{children}</ConferenceShell>;
}
