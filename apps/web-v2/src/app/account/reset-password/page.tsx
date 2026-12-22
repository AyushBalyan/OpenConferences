import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ResetPassword } from '@/flow/account';
import { ParticipantEntry } from '@/flow/entry';

export const metadata: Metadata = { title: 'Choose a new password' };

export default function Page() {
  return (
    <ParticipantEntry>
      {/* The form reads the address, which is only known in the browser. */}
      <Suspense fallback={null}>
        <ResetPassword />
      </Suspense>
    </ParticipantEntry>
  );
}
