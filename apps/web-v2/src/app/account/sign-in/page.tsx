import { AccountEntry } from '@/flow/account-entry';
import type { Metadata } from 'next';
import { Suspense } from 'react';
import { SignIn } from '@/flow/account';

export const metadata: Metadata = { title: 'Sign in' };

export default function Page() {
  return (
    <AccountEntry>
      <Suspense fallback={null}>
        <SignIn />
      </Suspense>
    </AccountEntry>
  );
}
