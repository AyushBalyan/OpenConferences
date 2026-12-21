import { ParticipantEntry } from '@/flow/entry';
import type { Metadata } from 'next';
import { Suspense } from 'react';
import { Invitation } from '@/invitation/invitation';

export const metadata: Metadata = { title: 'Reviewer invitation', referrer: 'no-referrer' };

export default function Page() {
  return (
    <ParticipantEntry>
      {/* The page reads the link's token from the address, which is only known in the browser. */}
      <Suspense fallback={null}>
        <Invitation />
      </Suspense>
    </ParticipantEntry>
  );
}
