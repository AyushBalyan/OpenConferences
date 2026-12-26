import type { Metadata } from 'next';
import { Suspense } from 'react';
import { Registrations } from '@/running/registrations';

export const metadata: Metadata = { title: 'Registration' };

export default function Page() {
  return (
    // The screen keeps its view, filters and the open row in the address.
    <Suspense fallback={null}>
      <Registrations />
    </Suspense>
  );
}
