'use client';

import { Button } from '@/components';
import { Interruption } from '@/components/interruption';
import { ParticipantEntry } from '@/flow/entry';

export default function ScreenError({ reset }: { error: Error; reset: () => void }) {
  return (
    <ParticipantEntry>
      <Interruption
        title="Something went wrong on this screen"
        retry={
          <Button kind="main" onClick={reset}>
            Try again
          </Button>
        }
      >
        Try opening this page again. If you were saving changes, check what was saved before
        repeating the action.
      </Interruption>
    </ParticipantEntry>
  );
}
