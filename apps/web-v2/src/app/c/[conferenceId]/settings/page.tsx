import type { Metadata } from 'next';
import { Suspense } from 'react';
import { Settings } from '@/settings/settings';

export const metadata: Metadata = { title: 'Settings' };

export default function Page() {
  return (
    // The open section is kept in the address.
    <Suspense fallback={null}>
      <Settings />
    </Suspense>
  );
}
