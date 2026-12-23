'use client';

import { AccountEntry } from '@/flow/account-entry';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { rolesAsNouns } from '@/shell/nav';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { AcceptInvitationFromLinkResponse } from '@openconferences/schemas';
import { Button, ButtonLink, Message, TextField, Loading } from '@/components';
import { useLoad } from '@/lib/use-load';
import { apiBaseUrl } from '@/lib/api';
import { ApiProblem, api, expectStatus, problemText } from '@/lib/browser-api';
import { authClient } from '@/lib/auth';
import { Glyph } from '@/components/glyph';
import { Panel, HomeLink } from './panel';
import s from './invitation.module.css';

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
  | { is: 'accepted'; result: AcceptInvitationFromLinkResponse };

function invitationAddress(invitationToken: string): string {
  return `/invitation?invitationToken=${encodeURIComponent(invitationToken)}`;
}

/** The first visit of a new reviewer: a name to be greeted by, and a password if they want one. */
function FirstVisit({ onDone }: { onDone: () => void }) {
  const [name, setName] = useState('');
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
    <form onSubmit={save} noValidate>
      <TextField
        label="Your name"
        hint="Emails about your reviews greet you by this name."
        autoComplete="name"
        placeholder="Full name"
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
        Continue <Glyph name="Arrow" />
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
  return <InvitationAnswer key={params.toString()} />;
}

function InvitationAnswer() {
  const [switching, setSwitching] = useState(false);
  const [switchFailed, setSwitchFailed] = useState(false);
  const params = useSearchParams();
  const signInToken = params.get('token')?.trim() ?? '';
  const invitationToken = params.get('invitationToken')?.trim() ?? '';
  const error = params.get('error');
  const [stage, setStage] = useState<Stage>({ is: 'working' });
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;

    if (error && Object.hasOwn(INVITATION_PROBLEMS, error)) {
      setStage({ is: 'problem', code: error });
      return;
    }
    if (invitationToken.length < 32) {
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
        setStage({ is: 'accepted', result });
      } catch (caught) {
        setStage({
          is: 'problem',
          code: caught instanceof ApiProblem ? (caught.code ?? null) : null,
          text: problemText(caught, "We couldn't accept this invitation. Try the link again."),
        });
      }
    })();
  }, [error, invitationToken, signInToken]);

  const next = encodeURIComponent(invitationAddress(invitationToken));
  const signIn = `/account/sign-in?next=${next}`;
  async function switchAccount() {
    if (switching) return;
    setSwitching(true);
    setSwitchFailed(false);
    try {
      const result = await authClient.signOut();
      if (!result.error) {
        window.location.replace(signIn);
        return;
      }
    } catch {
      // Keep the return link available if signing out fails.
    }
    setSwitching(false);
    setSwitchFailed(true);
  }

  return (
    <AccountEntry showContext={false} scene={stage.is === 'accepted' ? 'manuscript' : 'letter'}>
      {renderAnswer()}
    </AccountEntry>
  );
  function renderAnswer() {
    if (stage.is === 'working')
      return (
        <Panel title="Opening your invitation">
          <Loading label="Checking your invitation" shape="lines" count={3} />
        </Panel>
      );

    if (stage.is === 'sign-in')
      return (
        <Panel title="Sign in to accept your invitation">
          <p>
            Use the email address that received the invitation. If you’re new here, create an
            account with that address.
          </p>
          <div className={s.identity}>
            <Glyph name="Messages" size={22} />
            Signing in accepts this invitation and any others waiting from the same organisation.
          </div>
          <div className={s.actions}>
            <ButtonLink kind="main" href={signIn}>
              Sign in <Glyph name="Arrow" />
            </ButtonLink>
            <ButtonLink kind="quiet" href={`/account/create?next=${next}`}>
              Create an account
            </ButtonLink>
          </div>
        </Panel>
      );

    if (stage.is === 'problem') {
      const known =
        stage.code && Object.hasOwn(INVITATION_PROBLEMS, stage.code)
          ? INVITATION_PROBLEMS[stage.code]
          : undefined;
      return (
        <Panel tone="attention" title={known?.title ?? "We couldn't accept this invitation"}>
          <p>{known?.text ?? stage.text ?? 'Try the link from your invitation email again.'}</p>
          {switchFailed && <Message tone="danger">We couldn’t sign you out. Try again.</Message>}
          <div className={s.actions}>
            {stage.code === 'INVITATION_OTHER_ADDRESS' && (
              <Button kind="main" busy={switching} onClick={() => void switchAccount()}>
                Sign out and use another account
              </Button>
            )}
            {!known && (
              <Button kind="main" onClick={() => window.location.reload()}>
                Try again
              </Button>
            )}
            <HomeLink />
          </div>
        </Panel>
      );
    }

    return <Accepted result={stage.result} />;
  }
}

// Retry the profile read independently. Acceptance can include other invitations.
function Accepted({ result }: { result: AcceptInvitationFromLinkResponse }) {
  const [completed, setCompleted] = useState(false);
  const profile = useLoad(
    async () => expectStatus(await api.auth.me(), 200, 'We couldn’t load your profile.'),
    [],
  );
  if (profile.state !== 'ready')
    return (
      <Panel label="Invitation accepted" tone="accepted" title={result.conferenceName}>
        {profile.state === 'failed' ? (
          <>
            <Message tone="danger">{profile.problem}</Message>
            <Button onClick={profile.reload}>Try again</Button>
            <HomeLink />
          </>
        ) : (
          <Loading label="Loading your profile" shape="lines" count={3} />
        )}
      </Panel>
    );
  const askName = !completed && isPlaceholderName(profile.data.name, profile.data.email);
  const { invitation, organizationName, conferenceName, alsoAccepted } = result;
  const roles = invitation.roles?.length ? invitation.roles : ['REVIEWER'];
  const asWhat = rolesAsNouns(roles) || 'a member';
  const conference = `/c/${invitation.conferenceId}`;
  const reviewer = roles.length === 1 && roles[0] === 'REVIEWER';
  return (
    <Panel
      label="Invitation accepted"
      tone="accepted"
      title={
        askName ? 'Welcome. What should we call you?' : `You are ${asWhat} for ${conferenceName}`
      }
    >
      {askName && (
        <p>
          You are now {asWhat} for {conferenceName}.
        </p>
      )}
      <div className={s.identity}>
        <Glyph name="Messages" size={22} />
        <div>
          <strong>{organizationName}</strong>
          <div>{invitation.email}</div>
        </div>
      </div>
      {askName ? (
        <FirstVisit onDone={() => setCompleted(true)} />
      ) : (
        <>
          <p>
            {reviewer
              ? 'We’ll email you when a paper is assigned. You can find assignments and deadlines in My reviews.'
              : 'Open the conference to get started. Organisers and chairs need to enable sign-in codes by email.'}
          </p>
          <div className={s.actions}>
            <ButtonLink kind="main" href={conference}>
              Open the conference <Glyph name="Arrow" />
            </ButtonLink>
            {roles.includes('REVIEWER') && (
              <ButtonLink kind="quiet" href={conference + '/my-reviews'}>
                My reviews
              </ButtonLink>
            )}
          </div>
        </>
      )}
      {alsoAccepted.length > 0 && (
        <div className={s.others}>
          <strong>Also accepted from {organizationName}</strong>
          {alsoAccepted.map((other) =>
            askName ? (
              <span key={other.id}>{other.conferenceName}</span>
            ) : (
              <Link key={other.id} href={`/c/${other.conferenceId}`}>
                {other.conferenceName}
                <Glyph name="Arrow" />
              </Link>
            ),
          )}
        </div>
      )}
    </Panel>
  );
}
