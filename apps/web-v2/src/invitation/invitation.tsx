'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { rolesAsNouns } from '@/shell/nav';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { AcceptInvitationFromLinkResponse } from '@openconferences/schemas';
import {
  Button,
  ButtonLink,
  EmptyState,
  Message,
  SectionCard,
  TextField,
  Loading,
} from '@/components';
import { apiBaseUrl } from '@/lib/api';
import { ApiProblem, api, expectStatus, problemText } from '@/lib/browser-api';
import flow from '@/flow/flow.module.css';

/** Why an invitation cannot be used, in the product's words. */
export const INVITATION_PROBLEMS: Record<string, { title: string; text: string }> = {
  INVITATION_EXPIRED: {
    title: 'This invitation has expired',
    text: 'Ask the organisers of the conference to send you a new one.',
  },
  INVITATION_REVOKED: {
    title: 'This invitation was withdrawn',
    text: 'The organisers removed it. Write to them if you think this is a mistake.',
  },
  INVITATION_DECLINED: {
    title: 'This invitation was declined',
    text: 'If you have changed your mind, ask the organisers to invite you again.',
  },
  INVITATION_OTHER_ADDRESS: {
    title: 'This invitation is for another email address',
    text: 'Sign out, then sign in or create an account with the address the invitation was sent to.',
  },
  INVITATION_USED: {
    title: 'This invitation was already accepted',
    text: 'If that was you, sign in with the invited address to see the conference.',
  },
  INVITATION_NOT_FOUND: {
    title: "We couldn't find this invitation",
    text: 'Open the newest link from your invitation email, or ask the organisers for a new one.',
  },
};

/** No name yet, or one made up from the email address, which nobody should be greeted by. */
export function isPlaceholderName(name: string, email: string): boolean {
  const local = email.split('@')[0]?.trim().toLowerCase() ?? '';
  const given = name.trim().toLowerCase();
  return given.length === 0 || given === local || given === email.trim().toLowerCase();
}

type Stage =
  | { is: 'working' }
  | { is: 'sign-in' }
  | { is: 'problem'; code: string | null; text?: string }
  | { is: 'accepted'; result: AcceptInvitationFromLinkResponse; askName: boolean; name: string };

function invitationAddress(invitationToken: string): string {
  return `/invitation?invitationToken=${encodeURIComponent(invitationToken)}`;
}

/** The first visit of a new reviewer: a name to be greeted by, and a password if they want one. */
function FirstVisit({ name: before, onDone }: { name: string; onDone: () => void }) {
  const [name, setName] = useState(before);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setProblem(null);
    if (password && password.length < 8) {
      setProblem('Choose a password of at least 8 characters, or leave it empty.');
      return;
    }
    setBusy(true);
    try {
      expectStatus(
        await api.auth.updateMe({ body: { name: name.trim() } }),
        200,
        "We couldn't save your name. Try again.",
      );
      if (password)
        expectStatus(
          await api.auth.setFirstPassword({ body: { password } }),
          200,
          "We couldn't save your password. You can set it later under Profile and security.",
        );
      onDone();
    } catch (error) {
      setProblem(problemText(error, "We couldn't save your details. Try again."));
      setBusy(false);
    }
  };

  return (
    <form className={flow.stack} onSubmit={save} noValidate>
      <TextField
        label="Your name"
        hint="Emails about your reviews greet you by this name."
        autoComplete="name"
        autoFocus
        required
        maxLength={255}
        value={name}
        onChange={(event) => setName(event.target.value)}
      />
      <TextField
        label="Password (optional)"
        type="password"
        autoComplete="new-password"
        hint="At least 8 characters. You can also set one later under Profile and security."
        value={password}
        onChange={(event) => setPassword(event.target.value)}
      />
      {problem ? <Message tone="danger">{problem}</Message> : null}
      <Button kind="main" type="submit" busy={busy} disabled={!name.trim()}>
        Continue
      </Button>
    </form>
  );
}

/**
 * The one reviewer invitation page (decision D20). The button in an emailed
 * invitation signs the person in and accepts it; a link shared by hand asks
 * them to sign in with the invited address first. It also says why a link
 * failed.
 */
export function Invitation() {
  const params = useSearchParams();
  const signInToken = params.get('token')?.trim() ?? '';
  const invitationToken = params.get('invitationToken')?.trim() ?? '';
  const error = params.get('error');
  const [stage, setStage] = useState<Stage>({ is: 'working' });
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;

    if (error && INVITATION_PROBLEMS[error]) {
      setStage({ is: 'problem', code: error });
      return;
    }
    if (!invitationToken) {
      setStage({ is: 'problem', code: 'INVITATION_NOT_FOUND' });
      return;
    }
    // An emailed invitation carries a sign-in link. The API checks it, signs
    // the person in and sends them back here without it.
    if (signInToken && !error) {
      const back = new URL(invitationAddress(invitationToken), window.location.origin).toString();
      const verify = new URL(`${apiBaseUrl}/auth/magic-link/verify`);
      verify.searchParams.set('token', signInToken);
      verify.searchParams.set('callbackURL', back);
      verify.searchParams.set('errorCallbackURL', back);
      window.location.replace(verify.toString());
      return;
    }

    void (async () => {
      try {
        const answer = await api.review.acceptInvitationFromLink({
          body: { token: invitationToken },
        });
        // A sign-in link works once. Someone who opens it again, or who has a
        // link shared by hand, signs in with the invited address instead.
        if (answer.status === 401) {
          setStage({ is: 'sign-in' });
          return;
        }
        const result = expectStatus(answer, 200, "We couldn't accept this invitation.");
        const me = await api.auth.me();
        const profile = me.status === 200 ? me.body : null;
        const placeholder = profile ? isPlaceholderName(profile.name, profile.email) : false;
        setStage({
          is: 'accepted',
          result,
          askName: placeholder,
          name: profile && !placeholder ? profile.name : '',
        });
      } catch (caught) {
        setStage({
          is: 'problem',
          code: caught instanceof ApiProblem ? (caught.code ?? null) : null,
          text: problemText(caught, "We couldn't accept this invitation. Try the link again."),
        });
      }
    })();
  }, [error, invitationToken, signInToken]);

  if (stage.is === 'working') {
    return (
      <SectionCard>
        <h1 className={flow.title}>Reviewer invitation</h1>
        <Loading label="Opening your invitation" shape="lines" count={4} />
      </SectionCard>
    );
  }

  if (stage.is === 'sign-in') {
    const next = encodeURIComponent(invitationAddress(invitationToken));
    return (
      <SectionCard>
        <h1 className={flow.title}>Sign in to accept your invitation</h1>
        <p className={flow.text}>
          Use the email address the invitation was sent to. If you have no account yet, create one
          with that address.
        </p>
        <div className={flow.row}>
          <ButtonLink kind="main" href={`/account/sign-in?next=${next}`}>
            Sign in
          </ButtonLink>
          <ButtonLink kind="second" href={`/account/create?next=${next}`}>
            Create an account
          </ButtonLink>
        </div>
      </SectionCard>
    );
  }

  if (stage.is === 'problem') {
    const known = stage.code ? INVITATION_PROBLEMS[stage.code] : undefined;
    return (
      <SectionCard>
        <EmptyState
          illustration="notFound"
          title={known?.title ?? "We couldn't accept this invitation"}
          text={known?.text ?? stage.text ?? 'Try the link from your invitation email again.'}
        >
          <ButtonLink kind="second" href="/">
            Go to Home
          </ButtonLink>
        </EmptyState>
      </SectionCard>
    );
  }

  const { result } = stage;
  // An invitation gives the reviewer role unless it says otherwise.
  const given = result.invitation.roles?.length ? result.invitation.roles : ['REVIEWER'];
  const onlyReviews = given.length === 1 && given[0] === 'REVIEWER';
  const asWhat = rolesAsNouns(given) || 'a member';
  if (stage.askName) {
    return (
      <SectionCard>
        <p className={flow.kicker}>Invitation accepted</p>
        <h1 className={flow.title}>Welcome. What should we call you?</h1>
        <p className={flow.text}>
          You are now {asWhat} for {result.conferenceName}, run by {result.organizationName}.
        </p>
        <FirstVisit name={stage.name} onDone={() => setStage({ ...stage, askName: false })} />
      </SectionCard>
    );
  }

  return (
    <SectionCard>
      <EmptyState
        illustration="invited"
        title={`You are ${asWhat} for ${result.conferenceName}`}
        text={
          onlyReviews
            ? `${result.organizationName} will email you when a paper is assigned to you. Until then there is nothing you need to do.`
            : `Open the conference to start. You will be asked to switch on a sign-in code by email, which the people who run a conference need.`
        }
      >
        <ButtonLink kind="main" href={`/c/${result.invitation.conferenceId}`}>
          Open the conference
        </ButtonLink>
      </EmptyState>
      {result.alsoAccepted.length > 0 ? (
        <Message tone="good">
          You had other invitations from {result.organizationName}, which are accepted too:{' '}
          {result.alsoAccepted.map((other, index) => (
            <span key={other.id}>
              {index > 0 ? ', ' : ''}
              <Link href={`/c/${other.conferenceId}`}>{other.conferenceName}</Link>
            </span>
          ))}
          .
        </Message>
      ) : null}
    </SectionCard>
  );
}
