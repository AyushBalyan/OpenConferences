import type { Metadata } from 'next';
import { ButtonLink, EmptyState, SectionCard } from '@/components';
import { ParticipantEntry } from '@/flow/entry';

export const metadata: Metadata = { title: 'Page not found' };

export default function NotFound() {
  return (
    <ParticipantEntry>
      <SectionCard>
        <EmptyState
          illustration="notFound"
          title="This page isn't here"
          text="The address may be mistyped, or the page may have moved."
        >
          <ButtonLink kind="main" href="/">
            Go to Home
          </ButtonLink>
        </EmptyState>
      </SectionCard>
    </ParticipantEntry>
  );
}
