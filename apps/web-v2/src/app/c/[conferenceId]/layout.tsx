import type { ReactNode } from 'react';
import { notFound } from 'next/navigation';
import { ConferenceShell } from '@/shell/conference-shell';

// Every screen inside a conference is the same page for everyone: its data is
// fetched in the browser, by the signed-in person. So the page is built once
// per address and served from the cache after that, not rendered on the server
// for every click. No addresses are built ahead of time; each is built the
// first time it is asked for.
export const dynamic = 'force-static';
export function generateStaticParams() {
  return [];
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Every screen inside a conference sits in the same frame: top bar, menu, then the screen. */
export default async function ConferenceLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ conferenceId: string }>;
}) {
  const { conferenceId } = await params;
  // Anything that is not a conference's id is not a page, and is not kept.
  if (!UUID.test(conferenceId)) notFound();
  return <ConferenceShell conferenceId={conferenceId}>{children}</ConferenceShell>;
}
