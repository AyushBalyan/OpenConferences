import type { Metadata } from 'next';
import { Suspense } from 'react';
import shell from '@/shell/shell.module.css';
import { SubmitForm } from '@/flow/submit-form';

export const metadata: Metadata = { title: 'Submit a paper' };

export default async function SubmitPage({
  params,
}: {
  params: Promise<{ conferenceId: string }>;
}) {
  const { conferenceId } = await params;
  return (
    <div className={`${shell.column} ${shell.narrow}`}>
      {/* The form reads the draft's id from the address, which is only known in the browser. */}
      <Suspense fallback={null}>
        <SubmitForm conferenceId={conferenceId} />
      </Suspense>
    </div>
  );
}
