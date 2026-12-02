import type { Metadata } from 'next';
import { Suspense } from 'react';
import { People } from '@/running/people';

export const metadata: Metadata = { title: 'People' };

export default function Page() {
  return (
    // The screen keeps its view and the open invitation in the address.
    <Suspense fallback={null}>
      <People />
    </Suspense>
  );
}
