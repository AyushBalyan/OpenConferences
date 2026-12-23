import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ForgotPassword } from '@/flow/account';
import { AccountEntry } from '@/flow/account-entry';

export const metadata: Metadata = { referrer: 'no-referrer', title: 'Forgot your password' };

export default function Page() {
  return (
    <AccountEntry>
      {/* The form reads the address, which is only known in the browser. */}
      <Suspense fallback={null}>
        <ForgotPassword />
      </Suspense>
    </AccountEntry>
  );
}
