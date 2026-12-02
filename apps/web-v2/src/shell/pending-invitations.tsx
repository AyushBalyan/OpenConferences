'use client';

import { useState } from 'react';
import type { MyPendingInvitation } from '@openconferences/schemas';
import { Button, Message, SectionCard } from '@/components';
import { api, expectStatus, problemText } from '@/lib/browser-api';
import { useLoad } from '@/lib/use-load';
import shell from './shell.module.css';
import { rolesAsNouns } from './nav';

function day(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { dateStyle: 'long' });
}

/**
 * Reviewer invitations that are waiting for this person's answer, on Home.
 * Nothing is accepted for someone who signs in without a link (decision D20),
 * so each one has Accept and Decline. Nothing is shown when there are none.
 */
export function PendingInvitations({ onAnswered }: { onAnswered: () => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [note, setNote] = useState<{ tone: 'good' | 'danger'; text: string } | null>(null);
  const invitations = useLoad(
    async () =>
      expectStatus(
        await api.review.listMyPendingInvitations(),
        200,
        "We couldn't check for invitations.",
      ).data,
    [],
  );

  const answer = async (invitation: MyPendingInvitation, accept: boolean) => {
    if (busy) return;
    setNote(null);
    setBusy(invitation.id);
    try {
      const call = accept ? api.review.acceptMyInvitation : api.review.declineMyInvitation;
      expectStatus(
        await call({ params: { invitationId: invitation.id } }),
        200,
        "We couldn't save your answer. Try again.",
      );
      setNote({
        tone: 'good',
        text: accept
          ? `You are now ${rolesAsNouns(invitation.roles ?? ['REVIEWER']) || 'a reviewer'} for ${invitation.conferenceName}.`
          : `You declined the invitation from ${invitation.conferenceName}.`,
      });
      invitations.reload();
      if (accept) onAnswered();
    } catch (error) {
      setNote({
        tone: 'danger',
        text: problemText(error, "We couldn't save your answer. Try again."),
      });
      invitations.reload();
    }
    setBusy(null);
  };

  const waiting = invitations.data ?? [];
  if (waiting.length === 0 && !note) return null;

  return (
    <SectionCard title="Invitations">
      {note ? <Message tone={note.tone}>{note.text}</Message> : null}
      {waiting.map((invitation) => (
        <div key={invitation.id} className={shell.cardRow}>
          <div>
            <p className={shell.strong}>{invitation.conferenceName}</p>
            <p className={shell.text}>
              To be {rolesAsNouns(invitation.roles ?? ['REVIEWER']) || 'a reviewer'}, from{' '}
              {invitation.organizationName}. Answer by {day(invitation.expiresAt)}.
            </p>
          </div>
          <div className={shell.barGroup}>
            <Button
              kind="second"
              busy={busy === invitation.id}
              disabled={busy !== null && busy !== invitation.id}
              onClick={() => void answer(invitation, true)}
            >
              Accept
            </Button>
            <Button
              kind="quiet"
              disabled={busy !== null}
              onClick={() => void answer(invitation, false)}
            >
              Decline
            </Button>
          </div>
        </div>
      ))}
    </SectionCard>
  );
}
