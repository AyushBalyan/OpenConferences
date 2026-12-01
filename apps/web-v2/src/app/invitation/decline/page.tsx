import type { Metadata } from 'next';
import { Suspense } from 'react';
import { DeclineInvitation } from '@/invitation/decline';
import flow from '@/flow/flow.module.css';

export const metadata: Metadata = { title: 'Decline an invitation', referrer: 'no-referrer' };

export default function Page() {
  return (
    <main className={flow.page}>
      <div className={flow.narrow}>
        {/* The page reads the link's token from the address, which is only known in the browser. */}
        <Suspense fallback={null}>
          <DeclineInvitation />
        </Suspense>
      </div>
    </main>
  );
}
