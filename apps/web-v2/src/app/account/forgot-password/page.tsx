import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ForgotPassword } from '@/flow/account';
import { ParticipantEntry } from '@/flow/entry';

export const metadata: Metadata = { title: 'Forgot your password' };

export default function Page() {
  return (
    <ParticipantEntry>
      {/* The form reads the address, which is only known in the browser. */}
      <Suspense fallback={null}>
        <ForgotPassword />
      </Suspense>
    </ParticipantEntry>
  );
}
