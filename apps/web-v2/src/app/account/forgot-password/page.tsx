import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ForgotPassword } from '@/flow/account';
import flow from '@/flow/flow.module.css';

export const metadata: Metadata = { title: 'Forgot your password' };

export default function Page() {
  return (
    <main className={flow.page}>
      <div className={flow.narrow}>
        {/* The form reads the address, which is only known in the browser. */}
        <Suspense fallback={null}>
          <ForgotPassword />
        </Suspense>
      </div>
    </main>
  );
}
