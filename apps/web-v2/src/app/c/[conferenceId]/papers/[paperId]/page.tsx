import type { Metadata } from 'next';
import { PaperPage } from '@/papers/paper-page';

export const metadata: Metadata = { title: 'Paper' };

export default async function Page({
  params,
}: {
  params: Promise<{ conferenceId: string; paperId: string }>;
}) {
  const { conferenceId, paperId } = await params;
  return <PaperPage key={paperId} conferenceId={conferenceId} paperId={paperId} />;
}
