import type { Metadata } from 'next';
import { Suspense } from 'react';
import { Decisions } from '@/running/decisions';

export const metadata: Metadata = { title: 'Decisions' };

export default function Page() {
  return (
    // The screen keeps its view, queue and open row in the address.
    <Suspense fallback={null}>
      <Decisions />
    </Suspense>
  );
}
