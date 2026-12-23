'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { Button, Message, TextArea, Loading } from '@/components';
import { apiBaseUrl } from '@/lib/api';
import { Panel, HomeLink } from './panel';
import s from './invitation.module.css';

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
  if (response.status === 400) return { state: 'INVALID', conferenceName: null };
  if (response.status === 429) throw new Error('Too many tries. Wait a minute, then try again.');
  if (!response.ok) throw new Error("We couldn't reach the invitation. Try again shortly.");
  return (await response.json()) as Answer;
}

/** Decline an invitation from the link in its email. The page asks before anything changes. */
export function DeclineInvitation() {
  const [token, setToken] = useState<string | null>(null);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [cancelled, setCancelled] = useState(false);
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
    let active = true;
    ask(fromHash, false)
      .then((result) => {
        if (active) setAnswer(result);
      })
      .catch(
        (error: unknown) =>
          active && setProblem(error instanceof Error ? error.message : 'Try again shortly.'),
      );
    return () => {
      active = false;
    };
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

  if (!answer)
    return (
      <Panel title="Reviewer invitation">
        {problem ? (
          <>
            <Message tone="danger">{problem}</Message>
            <Button onClick={() => window.location.reload()}>Try again</Button>
          </>
        ) : (
          <Loading label="Checking your invitation" shape="lines" count={3} />
        )}
      </Panel>
    );

  if (answer.confirmed)
    return (
      <Panel title="You declined the invitation" label="Response recorded">
        <p>
          Thank you for letting {answer.conferenceName ?? 'the organisers'} know. You can close this
          page.
        </p>
        <HomeLink />
      </Panel>
    );

  if (answer.state !== 'PENDING' && answer.state !== 'SENT') {
    const closed = CLOSED[answer.state] ?? CLOSED.INVALID!;
    return (
      <Panel title={closed.title} tone="attention">
        {answer.conferenceName && <strong>{answer.conferenceName}</strong>}
        <p>{closed.text}</p>
        <HomeLink />
      </Panel>
    );
  }

  if (cancelled)
    return (
      <Panel title="Your invitation is still open">
        <p>
          No response was sent. To accept, use the button in your invitation email for{' '}
          {answer.conferenceName ?? 'the conference'}.
        </p>
        <Button onClick={() => setCancelled(false)}>Return to invitation</Button>
      </Panel>
    );

  return (
    <Panel title="Decline this invitation?" tone="attention">
      <p>
        You were invited to review for <strong>{answer.conferenceName ?? 'a conference'}</strong>.
      </p>
      <form onSubmit={decline}>
        <TextArea
          label="Reason (optional)"
          hint="The organisers can see your reason."
          maxLength={1000}
          rows={4}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
        />
        {problem && <Message tone="danger">{problem}</Message>}
        <div className={s.actions}>
          <Button data-decline="" kind="danger" type="submit" busy={busy}>
            Decline the invitation
          </Button>
          <Button
            kind="quiet"
            disabled={busy}
            onClick={() => {
              setCancelled(true);
              setProblem(null);
              setReason('');
            }}
          >
            Cancel
          </Button>
        </div>
      </form>
    </Panel>
  );
}
