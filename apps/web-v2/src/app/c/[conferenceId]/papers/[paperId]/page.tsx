import type { Metadata } from 'next';
import flow from '@/flow/flow.module.css';
import { PaperView } from '@/flow/paper';

export const metadata: Metadata = { title: 'Your paper' };

export default async function PaperPage({
  params,
}: {
  params: Promise<{ conferenceId: string; paperId: string }>;
}) {
  const { conferenceId, paperId } = await params;
  return (
    <main className={flow.page}>
      <div className={flow.column}>
        <PaperView conferenceId={conferenceId} paperId={paperId} />
      </div>
    </main>
  );
}
