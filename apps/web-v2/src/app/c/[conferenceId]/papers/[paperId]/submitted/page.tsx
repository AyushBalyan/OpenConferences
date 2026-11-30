import type { Metadata } from 'next';
import flow from '@/flow/flow.module.css';
import { Submitted } from '@/flow/paper';

export const metadata: Metadata = { title: 'Paper submitted' };

export default async function SubmittedPage({
  params,
}: {
  params: Promise<{ conferenceId: string; paperId: string }>;
}) {
  const { conferenceId, paperId } = await params;
  return (
    <main className={flow.page}>
      <div className={flow.narrow}>
        <Submitted conferenceId={conferenceId} paperId={paperId} />
      </div>
    </main>
  );
}
