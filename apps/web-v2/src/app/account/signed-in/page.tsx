import type { Metadata } from 'next';
import { Illustration, SectionCard } from '@/components';
import flow from '@/flow/flow.module.css';

export const metadata: Metadata = { title: 'Signed in' };

/** Where someone lands after signing in without a submit link, until Home exists (Phase 4). */
export default function SignedInPage() {
  return (
    <main className={flow.page}>
      <div className={flow.narrow}>
        <SectionCard>
          <div className={flow.center}>
            <Illustration name="allDone" />
          </div>
          <h1 className={flow.title}>You&apos;re signed in</h1>
          <p className={flow.text}>
            To submit a paper, open the submit link the conference gave you.
          </p>
        </SectionCard>
      </div>
    </main>
  );
}
