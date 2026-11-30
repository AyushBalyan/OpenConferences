import type { Metadata } from 'next';
import shell from '@/shell/shell.module.css';
import { PaperView } from '@/flow/paper';

export const metadata: Metadata = { title: 'Your paper' };

export default async function PaperPage({
  params,
}: {
  params: Promise<{ conferenceId: string; paperId: string }>;
}) {
  const { conferenceId, paperId } = await params;
  return (
    <div className={`${shell.column} ${shell.narrow}`}>
      <PaperView conferenceId={conferenceId} paperId={paperId} />
    </div>
  );
}
