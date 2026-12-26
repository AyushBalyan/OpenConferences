'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Button, Message } from '@/components';
import { Glyph } from '@/components/glyph';
import { authClient } from '@/lib/auth';
import { api, expectStatus, problemText } from '@/lib/browser-api';
import { formatDeadline, isSubmitToken, readSubmitLink } from '@/lib/submit-link';
import { useLoad } from '@/lib/use-load';
import s from './submission-entry.module.css';

export function useJoinSubmission() {
  const router = useRouter();
  return async (token: string): Promise<string | null> => {
    try {
      const joined = expectStatus(
        await api.conferences.joinAsAuthor({ body: { token } }),
        200,
        "We couldn't open the submission form. Try the submit link again.",
      );
      router.replace(`/c/${joined.conferenceId}/submit`);
      return null;
    } catch (error) {
      return problemText(error, "We couldn't open the submission form. Try the submit link again.");
    }
  };
}

export function SubmissionActions({ token }: { token: string }) {
  const router = useRouter();
  const join = useJoinSubmission();
  const [busy, setBusy] = useState<'join' | 'switch' | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const session = useLoad(async () => {
    const result = await api.auth.me();
    return result.status === 401
      ? null
      : expectStatus(result, 200, "We couldn't check your account.");
  }, []);
  const signIn = `/account/sign-in?submit=${token}`;
  const proceed = async (action: 'join' | 'switch') => {
    if (busy) return;
    setBusy(action);
    setProblem(null);
    if (action === 'switch') {
      try {
        const result = await authClient.signOut();
        if (!result.error) {
          router.replace(signIn);
          return;
        }
      } catch {
        /* Stay on this page until sign-out succeeds. */
      }
      setProblem("We couldn't sign you out. Try again.");
    } else {
      const error = await join(token);
      if (!error) return;
      setProblem(error);
    }
    setBusy(null);
  };

  if (session.state === 'loading')
    return (
      <div role="status" className={s.loading}>
        Checking your account…
      </div>
    );
  if (session.state === 'failed')
    return (
      <Message tone="danger">
        {session.problem}{' '}
        <Button kind="quiet" onClick={session.reload}>
          Try again
        </Button>
      </Message>
    );
  if (!session.data)
    return (
      <div className={s.actions}>
        <Link className={s.primary} href={`/account/create?submit=${token}`}>
          Create an account to submit <Glyph name="Arrow" />
        </Link>
        <Link className={s.secondary} href={signIn}>
          I have an account
        </Link>
      </div>
    );
  return (
    <div className={s.actions}>
      <p>
        Signed in as <strong>{session.data.email}</strong>
      </p>
      {problem && <Message tone="danger">{problem}</Message>}
      <Button
        className={s.primary}
        kind="main"
        busy={busy === 'join'}
        disabled={busy === 'switch'}
        onClick={() => void proceed('join')}
      >
        Start a draft <Glyph name="Arrow" />
      </Button>
      <Button
        kind="quiet"
        busy={busy === 'switch'}
        disabled={busy === 'join'}
        onClick={() => void proceed('switch')}
      >
        Sign out and use another account
      </Button>
    </div>
  );
}

export function SubmissionContext() {
  const token = useSearchParams().get('submit');
  return isSubmitToken(token) ? <ConferenceSummary key={token} token={token} /> : null;
}

function ConferenceSummary({ token }: { token: string }) {
  const result = useLoad(() => readSubmitLink(token), [token]);
  const link = result.data?.ok ? result.data.link : null;
  const date =
    link?.state === 'OPEN' ? formatDeadline(link.submissionsCloseAt, link.timeZone) : null;
  return (
    <Link href={`/submit/${token}`} className={s.context}>
      <Glyph name="Previous" size={17} />
      <span>
        {link?.organizationName && <small>{link.organizationName}</small>}
        <strong>{link?.conferenceName ?? 'Submission details'}</strong>
        {date && <small>Submissions close {date}</small>}
        {result.state !== 'loading' && link?.state !== 'OPEN' && (
          <small>Check submission availability</small>
        )}
      </span>
    </Link>
  );
}
