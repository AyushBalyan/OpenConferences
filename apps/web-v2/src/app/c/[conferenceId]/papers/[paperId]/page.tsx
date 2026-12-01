import type { Metadata } from 'next';
import shell from '@/shell/shell.module.css';
import { PaperPage } from '@/papers/paper-page';

export const metadata: Metadata = { title: 'Your paper' };

export default async function Page({
  params,
}: {
  params: Promise<{ conferenceId: string; paperId: string }>;
}) {
  const { conferenceId, paperId } = await params;
  return (
    <div className={`${shell.column} ${shell.narrow}`}>
      <PaperPage conferenceId={conferenceId} paperId={paperId} />
    </div>
  );
}
