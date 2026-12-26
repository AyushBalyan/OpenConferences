import { AccountEntry } from '@/flow/account-entry';
import type { Metadata } from 'next';
import { Suspense } from 'react';
import { DeclineInvitation } from '@/invitation/decline';

export const metadata: Metadata = { title: 'Decline an invitation', referrer: 'no-referrer' };

export default function Page() {
  return (
    <AccountEntry showContext={false} scene="postbox">
      {/* The page reads the link's token from the address, which is only known in the browser. */}
      <Suspense fallback={null}>
        <DeclineInvitation />
      </Suspense>
    </AccountEntry>
  );
}
