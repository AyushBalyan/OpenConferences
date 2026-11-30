'use client';

import { Button, Message, SectionCard } from '@/components';
import flow from '@/flow/flow.module.css';

/** Shown when a screen fails in a way it did not handle itself. */
export default function ScreenError({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className={flow.page}>
      <div className={flow.narrow}>
        <SectionCard title="Something went wrong on this screen">
          <Message tone="danger">
            Nothing you entered elsewhere is lost. Try again; if it keeps happening, tell the
            organisers what you were doing.
          </Message>
          <div>
            <Button kind="main" onClick={reset}>
              Try again
            </Button>
          </div>
        </SectionCard>
      </div>
    </main>
  );
}
