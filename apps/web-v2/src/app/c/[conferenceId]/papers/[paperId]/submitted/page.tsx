import type { Metadata } from 'next';
import shell from '@/shell/shell.module.css';
import { Submitted } from '@/flow/paper';

export const metadata: Metadata = { title: 'Paper submitted' };

export default async function SubmittedPage({
  params,
}: {
  params: Promise<{ conferenceId: string; paperId: string }>;
}) {
  const { conferenceId, paperId } = await params;
  return (
    <div className={`${shell.column} ${shell.narrow}`}>
      <Submitted conferenceId={conferenceId} paperId={paperId} />
    </div>
  );
}
