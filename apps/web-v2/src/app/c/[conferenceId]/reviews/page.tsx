import type { Metadata } from 'next';
import { Suspense } from 'react';
import { Reviews } from '@/running/reviews';

export const metadata: Metadata = { title: 'Reviews' };

export default function Page() {
  return (
    // The workspace keeps its view, queue and open row in the address.
    <Suspense fallback={null}>
      <Reviews />
    </Suspense>
  );
}
