import type { Metadata } from 'next';
import { Suspense } from 'react';
import { Messages } from '@/running/messages';

export const metadata: Metadata = { title: 'Messages' };

export default function Page() {
  return (
    // The screen keeps its view and the open email in the address.
    <Suspense fallback={null}>
      <Messages />
    </Suspense>
  );
}
