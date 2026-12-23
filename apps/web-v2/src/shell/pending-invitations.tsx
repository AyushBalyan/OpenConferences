'use client';

import { useState } from 'react';
import type { MyPendingInvitation } from '@openconferences/schemas';
import { Button, Message, SectionCard, Modal } from '@/components';
import { api, expectStatus, problemText } from '@/lib/browser-api';
import { useLoad } from '@/lib/use-load';
import { Glyph } from '@/components/glyph';
import s from './pending-invitations.module.css';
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
  const [confirm, setConfirm] = useState<MyPendingInvitation | null>(null);
  const [busy, setBusy] = useState<{ id: string; accept: boolean } | null>(null);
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
    setConfirm(null);
    setBusy({ id: invitation.id, accept });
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
  if (invitations.state === 'failed')
    return (
      <SectionCard title="Invitations">
        {note && <Message tone={note.tone}>{note.text}</Message>}
        <Message tone="danger">
          {invitations.problem}{' '}
          <Button kind="quiet" onClick={invitations.reload}>
            Try again
          </Button>
        </Message>
      </SectionCard>
    );
  if (waiting.length === 0 && !note) return null;

  return (
    <SectionCard title="Invitations">
      {note ? <Message tone={note.tone}>{note.text}</Message> : null}
      <div className={s.list}>
        {waiting.map((invitation) => (
          <div key={invitation.id} className={s.row}>
            <div className={s.details}>
              <span>
                {invitation.organizationName} invites you to be{' '}
                {rolesAsNouns(invitation.roles ?? []) || 'a reviewer'}
              </span>
              <strong>{invitation.conferenceName}</strong>
              <span className={s.due}>
                <Glyph name="Calendar" size={16} /> Answer by{' '}
                <time dateTime={invitation.expiresAt}>{day(invitation.expiresAt)}</time>
              </span>
            </div>
            <div className={s.options}>
              <Button
                kind="main"
                busy={busy?.id === invitation.id && busy.accept}
                disabled={!!busy}
                onClick={() => void answer(invitation, true)}
              >
                Accept
              </Button>
              <Button
                kind="quiet"
                busy={busy?.id === invitation.id && !busy.accept}
                disabled={!!busy}
                onClick={() => setConfirm(invitation)}
              >
                Decline
              </Button>
            </div>
          </div>
        ))}
      </div>
      <Modal
        warning
        open={!!confirm}
        title="Decline this invitation?"
        onClose={() => setConfirm(null)}
        actions={
          <>
            <Button onClick={() => setConfirm(null)}>Keep invitation</Button>
            <Button kind="danger" onClick={() => confirm && void answer(confirm, false)}>
              Decline the invitation
            </Button>
          </>
        }
      >
        {confirm && (
          <p>
            You’ll decline the invitation to join <strong>{confirm.conferenceName}</strong>. If you
            change your mind, {confirm.organizationName} will need to invite you again.
          </p>
        )}
      </Modal>
    </SectionCard>
  );
}
