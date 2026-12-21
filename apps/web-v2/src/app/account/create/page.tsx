import { ParticipantEntry } from '@/flow/entry';
import type { Metadata } from 'next';
import { isSubmitToken } from '@/lib/submit-link';
import flow from '@/flow/flow.module.css';
import { Suspense } from 'react';
import { CreateAccount } from '@/flow/account';

export const metadata: Metadata = { title: 'Create your account' };

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ submit?: string }>;
}) {
  const { submit } = await searchParams;
  const form = (
    <Suspense fallback={null}>
      <CreateAccount />
    </Suspense>
  );
  return isSubmitToken(submit) ? (
    <ParticipantEntry>{form}</ParticipantEntry>
  ) : (
    <main className={flow.page}>
      <div className={flow.narrow}>{form}</div>
    </main>
  );
}
