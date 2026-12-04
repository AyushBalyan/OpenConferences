import { Suspense } from 'react';
import { notFound } from 'next/navigation';
import { ConferenceWorkspaceProvider } from '@/components/dashboard/conference-workspace';

/*
 * Every screen of a conference is the same page for everyone: its data is
 * fetched by the browser afterwards. So these routes are built once and
 * served from the nearest edge, not rendered by a function on each visit.
 * `force-static` here covers every route beneath, including those with a
 * second id; the empty list means each conference's pages are built the
 * first time they are asked for and kept.
 */
export const dynamic = 'force-static';

export function generateStaticParams() {
  return [];
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function ConferenceLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  // Anything that is not an id would otherwise be built and kept as a page.
  if (!UUID.test(id)) notFound();

  return (
    <ConferenceWorkspaceProvider conferenceId={id}>
      {/* Some screens read the address's query, which a static page only knows in the browser. */}
      <Suspense fallback={null}>{children}</Suspense>
    </ConferenceWorkspaceProvider>
  );
}
