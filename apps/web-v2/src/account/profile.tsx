'use client';

import { useState, type FormEvent } from 'react';
import { Badge, Button, Message, PageHeader, SectionCard, TagField, TextField } from '@/components';
import { authClient, authProblem } from '@/lib/auth';
import { api, expectStatus, problemText } from '@/lib/browser-api';
import { useLoad } from '@/lib/use-load';
import { SignedIn, useMe, useRefreshMe } from '@/shell/session';
import shell from '@/shell/shell.module.css';
import { PersonalWorkspace } from '@/shell/personal';
import s from '@/shell/personal.module.css';
import { Initials } from '@/running/work-list';
import flow from '@/flow/flow.module.css';

const RESEARCH_FIELDS_MAX = 30;

type Note = { tone: 'good' | 'danger'; text: string } | null;

function Notice({ note }: { note: Note }) {
  return note ? <Message tone={note.tone}>{note.text}</Message> : null;
}

function Details() {
  const me = useMe();
  const refresh = useRefreshMe();
  const [name, setName] = useState(me.name);
  const [affiliation, setAffiliation] = useState(me.affiliation);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note>(null);
  const changed = name.trim() !== me.name || affiliation.trim() !== me.affiliation;

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setNote(null);
    setBusy(true);
    try {
      expectStatus(
        await api.auth.updateMe({
          body: { name: name.trim(), affiliation: affiliation.trim() || null },
        }),
        200,
        "We couldn't save your details. Check them and try again.",
      );
      refresh();
      setNote({ tone: 'good', text: 'Your details are saved.' });
    } catch (error) {
      setNote({ tone: 'danger', text: problemText(error, "We couldn't save your details.") });
    }
    setBusy(false);
  };

  return (
    <SectionCard title="Your details">
      <form className={flow.stack} onSubmit={save} noValidate>
        <TextField
          label="Your name"
          autoComplete="name"
          required
          maxLength={255}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <TextField
          label="Affiliation"
          autoComplete="organization"
          hint="Where you work or study."
          maxLength={500}
          value={affiliation}
          onChange={(event) => setAffiliation(event.target.value)}
        />
        <TextField
          label="Email"
          value={me.email}
          readOnly
          hint="Your email cannot be changed here. Ask an organiser of your conference."
        />
        <Notice note={note} />
        <div>
          <Button kind="main" type="submit" busy={busy} disabled={!name.trim() || !changed}>
            Save details
          </Button>
        </div>
      </form>
    </SectionCard>
  );
}

function ResearchFields() {
  const me = useMe();
  const refresh = useRefreshMe();
  const [fields, setFields] = useState(me.researchFields);
  const [note, setNote] = useState<Note>(null);

  // Each change is saved as it is made, so there is no button to forget.
  const save = async (next: string[]) => {
    const before = fields;
    setFields(next);
    setNote(null);
    try {
      const saved = expectStatus(
        await api.auth.updateMe({ body: { researchFields: next } }),
        200,
        "We couldn't save your research fields. Try again.",
      );
      setFields(saved.researchFields ?? next);
      refresh();
      setNote({ tone: 'good', text: 'Your research fields are saved.' });
    } catch (error) {
      setFields(before);
      setNote({
        tone: 'danger',
        text: problemText(error, "We couldn't save your research fields. Try again."),
      });
    }
  };

  return (
    <SectionCard title="Research fields">
      <div className={flow.stack}>
        <TagField
          label="What you work on"
          hint="Type a field and press Enter. Organisers see these when they choose reviewers."
          placeholder="For example: remote sensing"
          tags={fields}
          onAdd={(field) => {
            const clean = field.trim().slice(0, 100);
            const known = fields.some((item) => item.toLowerCase() === clean.toLowerCase());
            if (clean && !known && fields.length < RESEARCH_FIELDS_MAX)
              void save([...fields, clean]);
          }}
          onRemove={(field) => void save(fields.filter((item) => item !== field))}
        />
        <Notice note={note} />
      </div>
    </SectionCard>
  );
}

function Password() {
  const me = useMe();
  const refresh = useRefreshMe();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note>(null);

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setNote(null);
    if (next.length < 8) {
      setNote({ tone: 'danger', text: 'Choose a password of at least 8 characters.' });
      return;
    }
    setBusy(true);
    try {
      if (me.hasPassword) {
        const { error } = await authClient.changePassword({
          currentPassword: current,
          newPassword: next,
        });
        if (error) {
          setNote({
            tone: 'danger',
            text:
              error.status === 429
                ? authProblem(error, '')
                : 'Your current password is not right. Check it and try again.',
          });
          setBusy(false);
          return;
        }
      } else {
        expectStatus(
          await api.auth.setFirstPassword({ body: { password: next } }),
          200,
          "We couldn't set your password. Try again.",
        );
        refresh();
      }
      setCurrent('');
      setNext('');
      setNote({ tone: 'good', text: 'Your password is saved.' });
    } catch (error) {
      setNote({ tone: 'danger', text: problemText(error, "We couldn't set your password.") });
    }
    setBusy(false);
  };

  return (
    <SectionCard title="Password">
      <form className={flow.stack} onSubmit={save} noValidate>
        {me.hasPassword ? (
          <TextField
            label="Current password"
            type="password"
            autoComplete="current-password"
            required
            value={current}
            onChange={(event) => setCurrent(event.target.value)}
          />
        ) : (
          <p className={shell.text}>
            You joined from an invitation and have no password yet. Choose one so you can sign in
            without the invitation link.
          </p>
        )}
        <TextField
          label="New password"
          type="password"
          autoComplete="new-password"
          required
          hint="At least 8 characters."
          value={next}
          onChange={(event) => setNext(event.target.value)}
        />
        <Notice note={note} />
        <div>
          <Button
            kind="second"
            type="submit"
            busy={busy}
            disabled={!next || (me.hasPassword && !current)}
          >
            {me.hasPassword ? 'Change password' : 'Set password'}
          </Button>
        </div>
      </form>
    </SectionCard>
  );
}

function SignInCodes() {
  const me = useMe();
  const refresh = useRefreshMe();
  const [step, setStep] = useState<'idle' | 'password' | 'code'>('idle');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note>(null);

  const fail = (error: { status?: number; message?: string; code?: string }, text: string) => {
    setBusy(false);
    setNote({
      tone: 'danger',
      text:
        error.code === 'SIGN_IN_CODES_REQUIRED'
          ? 'Your role needs sign-in codes, so they stay on.'
          : error.status === 429
            ? authProblem(error, text)
            : text,
    });
  };

  const withPassword = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setNote(null);
    setBusy(true);
    if (me.signInCodes) {
      const { error } = await authClient.twoFactor.disable({ password });
      if (error) return fail(error, 'Your password is not right. Check it and try again.');
      setBusy(false);
      setPassword('');
      setStep('idle');
      refresh();
      setNote({ tone: 'good', text: 'Sign-in codes are off.' });
      return;
    }
    const enabled = await authClient.twoFactor.enable({ password, method: 'otp' });
    if (enabled.error)
      return fail(enabled.error, 'Your password is not right. Check it and try again.');
    const sent = await authClient.twoFactor.sendOtp({});
    if (sent.error) return fail(sent.error, "We couldn't email the code. Try again shortly.");
    setBusy(false);
    setPassword('');
    setStep('code');
  };

  const confirm = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setNote(null);
    setBusy(true);
    const { error } = await authClient.twoFactor.verifyOtp({ code: code.replace(/\D/g, '') });
    if (error) return fail(error, "That code didn't work. Check it, or start again.");
    setBusy(false);
    setCode('');
    setStep('idle');
    refresh();
    setNote({ tone: 'good', text: 'Sign-in codes are on.' });
  };

  return (
    <SectionCard id="codes" title="Sign-in codes">
      <div className={flow.stack}>
        <div className={flow.row}>
          <Badge tone={me.signInCodes ? 'good' : 'neutral'}>{me.signInCodes ? 'On' : 'Off'}</Badge>
          <p className={shell.text}>
            {me.signInCodes
              ? 'We email you a 6-digit code each time you sign in.'
              : 'When on, we email you a 6-digit code each time you sign in.'}
          </p>
        </div>
        <Notice note={note} />
        {step === 'idle' && me.signInCodes && me.signInCodesRequired ? (
          <p className={shell.text}>
            Chairs, organisers and organisation admins must use sign-in codes, so you cannot switch
            them off.
          </p>
        ) : null}
        {step === 'idle' && !me.hasPassword ? (
          <p className={shell.text}>Set a password first; it is asked for when you change this.</p>
        ) : null}
        {step === 'idle' && me.hasPassword && !(me.signInCodes && me.signInCodesRequired) ? (
          <div>
            <Button kind="second" onClick={() => (setNote(null), setStep('password'))}>
              {me.signInCodes ? 'Switch sign-in codes off' : 'Switch sign-in codes on'}
            </Button>
          </div>
        ) : null}
        {step === 'password' ? (
          <form className={flow.stack} onSubmit={withPassword} noValidate>
            <TextField
              label="Your password, to confirm it is you"
              type="password"
              autoComplete="current-password"
              autoFocus
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
            <div className={flow.row}>
              <Button kind="second" type="submit" busy={busy} disabled={!password}>
                {me.signInCodes ? 'Switch off' : 'Email me a code'}
              </Button>
              <Button kind="quiet" onClick={() => (setPassword(''), setStep('idle'))}>
                Cancel
              </Button>
            </div>
          </form>
        ) : null}
        {step === 'code' ? (
          <form className={flow.stack} onSubmit={confirm} noValidate>
            <TextField
              label="Code"
              hint={`We sent a 6-digit code to ${me.email}. It works for 10 minutes.`}
              inputMode="numeric"
              autoComplete="one-time-code"
              autoFocus
              required
              value={code}
              onChange={(event) => setCode(event.target.value)}
            />
            <div className={flow.row}>
              <Button kind="second" type="submit" busy={busy} disabled={!code.trim()}>
                Switch on
              </Button>
              <Button kind="quiet" onClick={() => (setCode(''), setStep('idle'))}>
                Cancel
              </Button>
            </div>
          </form>
        ) : null}
      </div>
    </SectionCard>
  );
}

function Devices() {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<Note>(null);
  const sessions = useLoad(async () => {
    const { data, error } = await authClient.listSessions();
    if (error) throw new Error('sessions');
    return data.length;
  }, []);
  const count = sessions.data ?? 1;

  const signOutOthers = async () => {
    if (busy) return;
    setNote(null);
    setBusy(true);
    const { error } = await authClient.revokeOtherSessions();
    setBusy(false);
    if (error) {
      setNote({ tone: 'danger', text: "We couldn't sign the other devices out. Try again." });
      return;
    }
    sessions.reload();
    setNote({ tone: 'good', text: 'You are signed out everywhere else.' });
  };

  return (
    <SectionCard title="Where you are signed in">
      <div className={flow.stack}>
        {sessions.state === 'failed' ? (
          <Message tone="danger">We couldn&apos;t check your devices. Reload the page.</Message>
        ) : (
          <p className={shell.text} role="status">
            {sessions.state === 'loading'
              ? 'Checking…'
              : count <= 1
                ? 'You are signed in on this device only.'
                : `You are signed in on ${count} devices, including this one.`}
          </p>
        )}
        <Notice note={note} />
        <div>
          <Button
            kind="second"
            busy={busy}
            disabled={sessions.state !== 'ready' || count <= 1}
            onClick={() => void signOutOthers()}
          >
            Sign out everywhere else
          </Button>
        </div>
      </div>
    </SectionCard>
  );
}

function AccountSummary() {
  const me = useMe();
  return (
    <div className={s.person}>
      <Initials name={me.name || me.email} />
      <div className={s.name}>
        <strong>{me.name || me.email}</strong>
        <span>{me.email}</span>
      </div>
      <a href="#codes">
        Sign-in codes{' '}
        <Badge tone={me.signInCodes ? 'good' : 'neutral'}>{me.signInCodes ? 'On' : 'Off'}</Badge>
      </a>
    </div>
  );
}
export function Profile() {
  return (
    <SignedIn>
      <PersonalWorkspace>
        <div className={shell.column}>
          <PageHeader
            title="Profile and security"
            lead="These settings apply to every conference you join."
          />
          <AccountSummary />
          <div className={s.columns}>
            <div className={s.stack}>
              <Details />
              <ResearchFields />
            </div>
            <div className={s.stack}>
              <Password />
              <SignInCodes />
              <Devices />
            </div>
          </div>
        </div>
      </PersonalWorkspace>
    </SignedIn>
  );
}
