import type { Metadata } from 'next';
import { Interruption } from '@/components/interruption';
import { ParticipantEntry } from '@/flow/entry';
export const metadata: Metadata = { title: 'Page not found' };

export default function NotFound() {
  return (
    <ParticipantEntry>
      <Interruption title="This page isn't here">
        Check the address or return home to find your conference. If you followed an invitation, ask
        the organiser for a fresh link.
      </Interruption>
    </ParticipantEntry>
  );
}
