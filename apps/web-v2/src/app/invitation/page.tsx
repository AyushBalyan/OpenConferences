import type { Metadata } from 'next';
import { Suspense } from 'react';
import { Invitation } from '@/invitation/invitation';
import flow from '@/flow/flow.module.css';

export const metadata: Metadata = { title: 'Reviewer invitation', referrer: 'no-referrer' };

export default function Page() {
  return (
    <main className={flow.page}>
      <div className={flow.narrow}>
        {/* The page reads the link's token from the address, which is only known in the browser. */}
        <Suspense fallback={null}>
          <Invitation />
        </Suspense>
      </div>
    </main>
  );
}
