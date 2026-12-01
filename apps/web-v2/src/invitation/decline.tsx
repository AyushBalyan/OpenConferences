'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { Button, EmptyState, Message, SectionCard, TextArea } from '@/components';
import { apiBaseUrl } from '@/lib/api';
import flow from '@/flow/flow.module.css';

interface Answer {
  state: string;
  conferenceName: string | null;
  confirmed?: boolean;
}

const CLOSED: Record<string, { title: string; text: string }> = {
  ACCEPTED: {
    title: 'This invitation was already accepted',
    text: 'If you can no longer review, write to the organisers of the conference.',
  },
  DECLINED: {
    title: 'This invitation was already declined',
    text: 'There is nothing more to do.',
  },
  EXPIRED: {
    title: 'This invitation has expired',
    text: 'There is nothing more to do. Write to the organisers if you would still like to review.',
  },
  REVOKED: {
    title: 'This invitation was withdrawn',
    text: 'There is nothing more to do.',
  },
  INVALID: {
    title: "We couldn't find this invitation",
    text: 'Open the newest link from your invitation email.',
  },
};

/** Asks the API about the invitation, or declines it. No account is needed, so no cookie is sent. */
async function ask(token: string, decline: boolean, reason = ''): Promise<Answer> {
  const response = await fetch(
    `${apiBaseUrl}/reviewer-invitations/public/${decline ? 'decline' : 'status'}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'omit',
      cache: 'no-store',
      body: JSON.stringify({
        token,
        ...(decline && reason.trim() ? { reason: reason.trim() } : {}),
      }),
    },
  );
  if (response.status === 429) throw new Error('Too many tries. Wait a minute, then try again.');
  if (!response.ok) throw new Error("We couldn't reach the invitation. Try again shortly.");
  return (await response.json()) as Answer;
}

/** Decline an invitation from the link in its email. The page asks before anything changes. */
export function DeclineInvitation() {
  const [token, setToken] = useState<string | null>(null);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    // The token travels after the "#", which browsers do not send to servers or put in logs.
    const fromHash = new URLSearchParams(window.location.hash.slice(1)).get('token') ?? '';
    setToken(fromHash);
    if (fromHash.length < 32) {
      setAnswer({ state: 'INVALID', conferenceName: null });
      return;
    }
    ask(fromHash, false)
      .then(setAnswer)
      .catch((error: unknown) =>
        setProblem(error instanceof Error ? error.message : 'Try again shortly.'),
      );
  }, []);

  const decline = async (event: FormEvent) => {
    event.preventDefault();
    if (!token || busy) return;
    setProblem(null);
    setBusy(true);
    try {
      setAnswer(await ask(token, true, reason));
    } catch (error) {
      setProblem(error instanceof Error ? error.message : 'Try again shortly.');
    }
    setBusy(false);
  };

  if (!answer) {
    return (
      <SectionCard>
        <h1 className={flow.title}>Reviewer invitation</h1>
        {problem ? (
          <Message tone="danger">{problem}</Message>
        ) : (
          <p className={flow.text} role="status">
            Checking your invitation…
          </p>
        )}
      </SectionCard>
    );
  }

  if (answer.confirmed) {
    return (
      <SectionCard>
        <EmptyState
          illustration="allDone"
          title="You declined the invitation"
          text={`Thank you for letting ${answer.conferenceName ?? 'the organisers'} know. There is nothing more to do.`}
        />
      </SectionCard>
    );
  }

  if (answer.state !== 'PENDING' && answer.state !== 'SENT') {
    const closed = CLOSED[answer.state] ?? CLOSED.INVALID!;
    return (
      <SectionCard>
        <EmptyState illustration="notFound" title={closed.title} text={closed.text} />
      </SectionCard>
    );
  }

  return (
    <SectionCard>
      <h1 className={flow.title}>Decline this invitation?</h1>
      <p className={flow.text}>
        You were invited to review for {answer.conferenceName ?? 'a conference'}. Nothing changes
        until you press the button below. To accept instead, close this page and use the button in
        your invitation email.
      </p>
      <form className={flow.stack} onSubmit={decline} noValidate>
        <TextArea
          label="Reason (optional)"
          hint="The organisers see this."
          maxLength={1000}
          rows={3}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
        />
        {problem ? <Message tone="danger">{problem}</Message> : null}
        <div>
          <Button kind="danger" type="submit" busy={busy}>
            Decline the invitation
          </Button>
        </div>
      </form>
    </SectionCard>
  );
}
