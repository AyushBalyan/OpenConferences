import type { Metadata } from 'next';
import { Suspense } from 'react';
import { Invitation } from '@/invitation/invitation';

export const metadata: Metadata = { title: 'Reviewer invitation', referrer: 'no-referrer' };

export default function Page() {
  return (
    <Suspense fallback={null}>
      <Invitation />
    </Suspense>
  );
}
