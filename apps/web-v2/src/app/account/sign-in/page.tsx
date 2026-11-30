import type { Metadata } from 'next';
import { Suspense } from 'react';
import { SignIn } from '@/flow/account';
import flow from '@/flow/flow.module.css';

export const metadata: Metadata = { title: 'Sign in' };

export default function Page() {
  return (
    <main className={flow.page}>
      <div className={flow.narrow}>
        {/* The form reads the submit link from the address, which is only known in the browser. */}
        <Suspense fallback={null}>
          <SignIn />
        </Suspense>
      </div>
    </main>
  );
}
