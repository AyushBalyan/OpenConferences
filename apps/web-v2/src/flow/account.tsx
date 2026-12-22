'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { Button, Choice, Message, SectionCard, TextField } from '@/components';
import { authClient, authProblem } from '@/lib/auth';
import { api, expectStatus, problemText } from '@/lib/browser-api';
import { isSubmitToken } from '@/lib/submit-link';
import { safeNext } from '@/shell/nav';
import { Glyph } from '@/components/glyph';
import ui from './account-entry.module.css';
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

/** What Sign in and Create an account hand each other: the submit link, or where to return to. */
function useCarried(token: string | null): string {
  const next = useNext();
  if (token) return `?submit=${encodeURIComponent(token)}`;
  return next ? `?next=${encodeURIComponent(next)}` : '';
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

function PasswordInput({
  create = false,
  value,
  onChange,
}: {
  create?: boolean;
  value: string;
  onChange: (value: string) => void;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <div className={ui.secret}>
      <TextField
        label="Password"
        type={visible ? 'text' : 'password'}
        required
        value={value}
        autoComplete={create ? 'new-password' : 'current-password'}
        placeholder={create ? 'At least 8 characters' : 'Enter your password'}
        onChange={(event) => onChange(event.target.value)}
      />
      <button
        type="button"
        aria-label={visible ? 'Hide characters' : 'Show characters'}
        title={visible ? 'Hide password' : 'Show password'}
        onClick={() => setVisible(!visible)}
      >
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          aria-hidden="true"
        >
          <path d="M2 12Q12 -4 22 12Q12 28 2 12Z" />
          <circle cx="12" cy="12" r="3" />
          {visible && <path d="M3 3L21 21" />}
        </svg>
      </button>
    </div>
  );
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
  const query = useCarried(token);

  const create = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setProblem(null);
    if (!name.trim()) {
      setProblem('Enter your name.');
      return;
    }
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
        <p className={ui.steps} data-confirm="">
          Step 2 of 2
        </p>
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
      <p className={ui.steps}>Step 1 of 2</p>
      <h1 className={flow.title}>Create your account</h1>
      <form className={flow.stack} onSubmit={create}>
        <TextField
          label="Your name"
          placeholder="Full name"
          autoComplete="name"
          required
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <TextField
          label="Email"
          placeholder="you@example.org"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
        <TextField
          label="Affiliation (optional)"
          placeholder="University or organisation"
          autoComplete="organization"
          value={affiliation}
          onChange={(event) => setAffiliation(event.target.value)}
        />
        <PasswordInput create value={password} onChange={setPassword} />
        {problem ? <Message tone="danger">{problem}</Message> : null}
        <Button kind="main" type="submit" busy={busy}>
          Create account <Glyph name="Arrow" />
        </Button>
      </form>
      <p className={flow.text}>
        Already have an account? <Link href={`/account/sign-in${query}`}>Sign in</Link>
      </p>
    </SectionCard>
  );
}

export function SignIn() {
  const token = useSubmitToken();
  const proceed = useContinue(token);
  const wasReset = useSearchParams().get('reset') === '1';
  const [step, setStep] = useState<'password' | 'code'>('password');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [trust, setTrust] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const query = useCarried(token);

  const sendCode = async (): Promise<boolean> => {
    const { error } = await authClient.twoFactor.sendOtp({});
    if (error) {
      setProblem(authProblem(error, "We couldn't email the code. Try again shortly."));
      return false;
    }
    return true;
  };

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
          : error.status === 429
            ? authProblem(error, '')
            : 'That email and password do not match.',
      );
      return;
    }
    if (data && 'twoFactorRedirect' in data && data.twoFactorRedirect) {
      // This account uses sign-in codes: email one and ask for it.
      await sendCode();
      setBusy(false);
      setStep('code');
      return;
    }
    const failed = await proceed();
    setBusy(false);
    if (failed) setProblem(failed);
  };

  const confirm = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setProblem(null);
    setNotice(null);
    setBusy(true);
    const { error } = await authClient.twoFactor.verifyOtp({
      code: code.replace(/\D/g, ''),
      trustDevice: trust,
    });
    if (error) {
      setBusy(false);
      setProblem(
        error.status === 429
          ? authProblem(error, '')
          : "That code didn't work. Check it, or send a new one.",
      );
      return;
    }
    const failed = await proceed();
    setBusy(false);
    if (failed) setProblem(failed);
  };

  const resend = async () => {
    setProblem(null);
    setNotice(null);
    if (await sendCode()) setNotice('We sent a new code.');
  };

  if (step === 'code') {
    return (
      <SectionCard>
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
          <Choice
            label="Don't ask for a code on this device for 30 days"
            checked={trust}
            onChange={(event) => setTrust(event.target.checked)}
          />
          {problem ? <Message tone="danger">{problem}</Message> : null}
          {notice ? <Message tone="good">{notice}</Message> : null}
          <Button kind="main" type="submit" busy={busy} disabled={!code.trim()}>
            Sign in <Glyph name="Arrow" />
          </Button>
        </form>
        <div className={flow.spread}>
          <span className={flow.text}>Nothing arrived? Check spam, or</span>
          <Button kind="quiet" onClick={() => void resend()}>
            Send a new code
          </Button>
        </div>
      </SectionCard>
    );
  }

  return (
    <SectionCard>
      <h1 className={flow.title}>Sign in</h1>
      <p className={ui.lead}>
        {token
          ? 'Sign in to start your paper submission.'
          : 'Welcome back to your conference workspace.'}
      </p>
      {wasReset ? (
        <Message tone="good">Your password is changed. Sign in with the new one.</Message>
      ) : null}
      <form className={flow.stack} onSubmit={signIn}>
        <TextField
          label="Email"
          placeholder="you@example.org"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
        <PasswordInput value={password} onChange={setPassword} />
        <Link className={ui.forgot} href="/account/forgot-password">
          Forgot your password?
        </Link>
        {problem ? <Message tone="danger">{problem}</Message> : null}
        <Button kind="main" type="submit" busy={busy}>
          Sign in <Glyph name="Arrow" />
        </Button>
      </form>

      <p className={flow.text}>
        New here? <Link href={`/account/create${query}`}>Create an account</Link>
      </p>
    </SectionCard>
  );
}

/** Asks for a link to choose a new password. The answer is the same whether or not the address has an account. */
export function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const send = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setProblem(null);
    setBusy(true);
    const { error } = await authClient.requestPasswordReset({
      email: email.trim(),
      redirectTo: `${window.location.origin}/account/reset-password`,
    });
    setBusy(false);
    if (error?.status === 429) {
      setProblem(authProblem(error, ''));
      return;
    }
    setSent(true);
  };

  if (sent) {
    return (
      <SectionCard>
        <h1 className={flow.title}>Check your email</h1>
        <p className={flow.text}>
          If {email.trim()} has an account, we have sent it a link to choose a new password. The
          link works for one hour.
        </p>
        <p className={flow.text}>
          <Link href="/account/sign-in">Back to sign in</Link>
        </p>
      </SectionCard>
    );
  }

  return (
    <SectionCard>
      <h1 className={flow.title}>Forgot your password?</h1>
      <p className={flow.text}>Enter your email and we will send a link to choose a new one.</p>
      <form className={flow.stack} onSubmit={send} noValidate>
        <TextField
          label="Email"
          type="email"
          autoComplete="email"
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
        {problem ? <Message tone="danger">{problem}</Message> : null}
        <Button kind="main" type="submit" busy={busy} disabled={!email.trim()}>
          Email me a link
        </Button>
      </form>
      <p className={flow.text}>
        Remembered it? <Link href="/account/sign-in">Back to sign in</Link>
      </p>
    </SectionCard>
  );
}

/** Chooses a new password, from the link in the reset email. */
export function ResetPassword() {
  const router = useRouter();
  const token = useSearchParams().get('token') ?? '';
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setProblem(null);
    if (password.length < 8) {
      setProblem('Choose a password of at least 8 characters.');
      return;
    }
    setBusy(true);
    const { error } = await authClient.resetPassword({ newPassword: password, token });
    if (error) {
      setBusy(false);
      setProblem(
        error.status === 429
          ? authProblem(error, '')
          : 'This link has expired or was already used. Ask for a new one.',
      );
      return;
    }
    router.replace('/account/sign-in?reset=1');
  };

  if (!token) {
    return (
      <SectionCard>
        <h1 className={flow.title}>This link is not complete</h1>
        <p className={flow.text}>Open the link from the email again, or ask for a new one.</p>
        <p className={flow.text}>
          <Link href="/account/forgot-password">Ask for a new link</Link>
        </p>
      </SectionCard>
    );
  }

  return (
    <SectionCard>
      <h1 className={flow.title}>Choose a new password</h1>
      <p className={flow.text}>
        You will be signed out on every device and asked to sign in again.
      </p>
      <form className={flow.stack} onSubmit={save} noValidate>
        <TextField
          label="New password"
          type="password"
          autoComplete="new-password"
          required
          autoFocus
          hint="At least 8 characters."
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
        {problem ? <Message tone="danger">{problem}</Message> : null}
        <Button kind="main" type="submit" busy={busy} disabled={!password}>
          Save the new password
        </Button>
      </form>
      {problem ? (
        <p className={flow.text}>
          <Link href="/account/forgot-password">Ask for a new link</Link>
        </p>
      ) : null}
    </SectionCard>
  );
}
