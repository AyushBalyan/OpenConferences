import { AccountEntry } from '@/flow/account-entry';
import type { Metadata } from 'next';
import { Suspense } from 'react';
import { CreateAccount } from '@/flow/account';

export const metadata: Metadata = { title: 'Create your account' };

export default function Page() {
  return (
    <AccountEntry>
      <Suspense fallback={null}>
        <CreateAccount />
      </Suspense>
    </AccountEntry>
  );
}
