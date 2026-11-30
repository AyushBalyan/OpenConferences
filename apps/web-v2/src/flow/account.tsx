'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { Button, Message, SectionCard, TextField } from '@/components';
import { authClient, authProblem } from '@/lib/auth';
import { api, expectStatus, problemText } from '@/lib/browser-api';
import { isSubmitToken } from '@/lib/submit-link';
import { safeNext } from '@/shell/nav';
import flow from './flow.module.css';

/** Where a new author's affiliation waits until their first paper is created. */
export const AFFILIATION_KEY = 'oc:submit:affiliation';

function useSubmitToken(): string | null {
  const value = useSearchParams().get('submit');
  return isSubmitToken(value) ? value : null;
}

/** The address someone was on their way to when they were asked to sign in. */
function useNext(): string | null {
  return safeNext(useSearchParams().get('next'));
}

/**
 * After signing in from a submit link: join the conference as an author and go
 * to its submission form. Without a link, go back to where the person was
 * heading, or to Home.
 */
function useContinue(token: string | null) {
  const router = useRouter();
  const next = useNext();
  return async (): Promise<string | null> => {
    if (!token) {
      router.replace(next ?? '/');
      return null;
    }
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

export function CreateAccount() {
  const token = useSubmitToken();
  const proceed = useContinue(token);
  const [step, setStep] = useState<'details' | 'code'>('details');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [affiliation, setAffiliation] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const query = token ? `?submit=${encodeURIComponent(token)}` : '';

  const create = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setProblem(null);
    if (password.length < 8) {
      setProblem('Choose a password of at least 8 characters.');
      return;
    }
    setBusy(true);
    const { error } = await authClient.signUp.email({
      name: name.trim(),
      email: email.trim(),
      password,
    });
    setBusy(false);
    if (error) {
      setProblem(authProblem(error, "We couldn't create the account. Check the details."));
      return;
    }
    if (affiliation.trim()) window.sessionStorage.setItem(AFFILIATION_KEY, affiliation.trim());
    setStep('code');
  };

  const confirm = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setProblem(null);
    setNotice(null);
    setBusy(true);
    const verified = await authClient.emailOtp.verifyEmail({
      email: email.trim(),
      otp: code.replace(/\D/g, ''),
    });
    if (verified.error) {
      setBusy(false);
      setProblem(
        authProblem(verified.error, "That code didn't work. Check it, or send a new one."),
      );
      return;
    }
    // The code confirms the address but does not sign in, so sign in with the
    // password that was just chosen; it never leaves this page's memory.
    const signedIn = await authClient.signIn.email({ email: email.trim(), password });
    if (signedIn.error) {
      setBusy(false);
      setProblem('Your email is confirmed. Sign in to continue.');
      return;
    }
    const failed = await proceed();
    setBusy(false);
    if (failed) setProblem(failed);
  };

  const resend = async () => {
    setProblem(null);
    const { error } = await authClient.emailOtp.sendVerificationOtp({
      email: email.trim(),
      type: 'email-verification',
    });
    if (error) setProblem(authProblem(error, "We couldn't send a new code. Try again shortly."));
    else setNotice('We sent a new code.');
  };

  if (step === 'code') {
    return (
      <SectionCard>
        <p className={flow.kicker}>Step 2 of 2</p>
        <h1 className={flow.title}>Enter the code we emailed you</h1>
        <p className={flow.text}>
          We sent a 6-digit code to {email.trim()}. It works for 10 minutes.
        </p>
        <form className={flow.stack} onSubmit={confirm} noValidate>
          <TextField
            label="Code"
            inputMode="numeric"
            autoComplete="one-time-code"
            autoFocus
            required
            value={code}
            onChange={(event) => setCode(event.target.value)}
          />
          {problem ? <Message tone="danger">{problem}</Message> : null}
          {notice ? <Message tone="good">{notice}</Message> : null}
          <Button kind="main" type="submit" busy={busy}>
            {token ? 'Confirm and start my submission' : 'Confirm'}
          </Button>
        </form>
        <div className={flow.spread}>
          <span className={flow.text}>Nothing arrived? Check spam, or</span>
          <Button kind="quiet" onClick={resend}>
            Send a new code
          </Button>
        </div>
      </SectionCard>
    );
  }

  return (
    <SectionCard>
      <p className={flow.kicker}>Step 1 of 2</p>
      <h1 className={flow.title}>Create your account</h1>
      <form className={flow.stack} onSubmit={create} noValidate>
        <TextField
          label="Your name"
          autoComplete="name"
          required
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <TextField
          label="Email"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
        <TextField
          label="Affiliation (optional)"
          autoComplete="organization"
          value={affiliation}
          onChange={(event) => setAffiliation(event.target.value)}
        />
        <TextField
          label="Password"
          type="password"
          autoComplete="new-password"
          required
          hint="At least 8 characters."
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
        {problem ? <Message tone="danger">{problem}</Message> : null}
        <Button kind="main" type="submit" busy={busy} disabled={!name.trim() || !email.trim()}>
          Create account
        </Button>
      </form>
      <p className={flow.text}>
        Already have one? <Link href={`/account/sign-in${query}`}>Sign in</Link>
      </p>
    </SectionCard>
  );
}

export function SignIn() {
  const token = useSubmitToken();
  const proceed = useContinue(token);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const query = token ? `?submit=${encodeURIComponent(token)}` : '';

  const signIn = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setProblem(null);
    setBusy(true);
    const { data, error } = await authClient.signIn.email({ email: email.trim(), password });
    if (error) {
      setBusy(false);
      setProblem(
        error.status === 403
          ? 'Confirm your email first. Create the account again to get a new code.'
          : authProblem(error, 'That email and password do not match.'),
      );
      return;
    }
    if (data && 'twoFactorRedirect' in data && data.twoFactorRedirect) {
      setBusy(false);
      setProblem(
        'This account uses sign-in codes, which the new app does not handle yet. Use the current app.',
      );
      return;
    }
    const failed = await proceed();
    setBusy(false);
    if (failed) setProblem(failed);
  };

  return (
    <SectionCard>
      <h1 className={flow.title}>Sign in</h1>
      <form className={flow.stack} onSubmit={signIn} noValidate>
        <TextField
          label="Email"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
        <TextField
          label="Password"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
        {problem ? <Message tone="danger">{problem}</Message> : null}
        <Button kind="main" type="submit" busy={busy} disabled={!email.trim() || !password}>
          Sign in
        </Button>
      </form>
      <p className={flow.text}>
        New here? <Link href={`/account/create${query}`}>Create an account</Link>
      </p>
    </SectionCard>
  );
}
