'use client';

import { Turnstile, type TurnstileInstance } from '@marsidev/react-turnstile';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Button, ButtonLink, Choice, Message, SectionCard, TextField } from '@/components';
import { authClient, authProblem } from '@/lib/auth';
import { useJoinSubmission } from './submission-entry';
import { isSubmitToken } from '@/lib/submit-link';
import { safeNext } from '@/shell/nav';
import { Glyph } from '@/components/glyph';
import ui from './account-entry.module.css';
import flow from './flow.module.css';

const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY;
function useChallenge() {
  const widget = useRef<TurnstileInstance | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const field = siteKey ? (
    <Turnstile
      ref={widget}
      siteKey={siteKey}
      options={{ theme: 'auto', size: 'flexible' }}
      onSuccess={setToken}
      onExpire={() => setToken(null)}
      onError={() => setToken(null)}
    />
  ) : null;
  return {
    field,
    ready: !siteKey || !!token,
    token,
    reset: () => {
      setToken(null);
      widget.current?.reset();
    },
    fresh: async () => {
      if (!siteKey) return null;
      const result = await widget.current?.getResponsePromise(60000);
      if (!result) throw new Error('Verification timed out');
      return result;
    },
  };
}
function verificationHeaders(token: string | null) {
  return token ? { headers: { 'cf-turnstile-response': token } } : undefined;
}

function useSubmitToken(): string | null {
  const search = useSearchParams();
  const value = search.get('submit') ?? search.get('authorJoin');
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
  const join = useJoinSubmission();
  return async (): Promise<string | null> => {
    if (token) return join(token);
    router.replace(next ?? '/');
    return null;
  };
}

function PasswordInput({
  create = false,
  label = 'Password',
  value,
  onChange,
}: {
  create?: boolean;
  label?: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const [visible, setVisible] = useState(false);
  return (
    <div className={ui.secret}>
      <TextField
        label={label}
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

function CodeInput({ code, onChange }: { code: string; onChange: (code: string) => void }) {
  return (
    <TextField
      label="Code"
      inputMode="numeric"
      autoComplete="one-time-code"
      autoFocus
      required
      value={code}
      onChange={(event) => onChange(event.target.value.replace(/\D/g, '').slice(0, 6))}
    />
  );
}

export function CreateAccount() {
  const challenge = useChallenge();
  const token = useSubmitToken();
  const proceed = useContinue(token);
  const [step, setStep] = useState<'details' | 'code' | 'verified' | 'recover' | 'retry'>(
    'details',
  );
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [affiliation, setAffiliation] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [resending, setResending] = useState(false);
  const query = useCarried(token);

  const signup = useRef<{ email: string; password: string } | null>(null);
  const verifying = useRef(false);
  const create = async (event: FormEvent) => {
    event.preventDefault();
    if (busy || !challenge.ready) return;
    setProblem(null);
    if (!name.trim()) {
      setProblem('Enter your name.');
      return;
    }
    if (!affiliation.trim()) {
      setProblem('Enter your affiliation.');
      return;
    }
    if (password.length < 8) {
      setProblem('Choose a password of at least 8 characters.');
      return;
    }
    setBusy(true);
    const credentials = { email: email.trim(), password };
    const details = { ...credentials, name: name.trim(), affiliation: affiliation.trim() };
    try {
      const { error } = await authClient.signUp.email(
        details,
        verificationHeaders(challenge.token),
      );
      if (error) {
        setProblem(authProblem(error, "We couldn't create the account. Check the details."));
        return;
      }
      signup.current = credentials;
      setEmail(credentials.email);
      setPassword('');
      setStep('code');
    } catch {
      setProblem("We couldn't reach the server. Check your connection and try again.");
    } finally {
      challenge.reset();
      setBusy(false);
    }
  };

  const advance = async () => {
    setStep('verified');
    const failed = await proceed();
    if (failed) {
      setProblem(failed);
      setStep('retry');
    }
  };

  const confirm = async (otp: string) => {
    const credentials = signup.current;
    if (!credentials || verifying.current || resending || otp.length !== 6) return;
    verifying.current = true;
    setProblem(null);
    setNotice(null);
    setBusy(true);
    try {
      // The signup token was consumed. Wait for a new challenge before consuming the OTP.
      const freshToken = await challenge.fresh();
      const verified = await authClient.emailOtp.verifyEmail({ email: credentials.email, otp });
      if (verified.error) {
        setProblem(authProblem(verified.error, 'Check the code or request a new one.'));
        setCode('');
        return;
      }
      signup.current = null;
      setStep('verified');
      // Keep the normal password, lockout and second-factor checks in place.
      const { data, error } = await authClient.signIn.email(
        credentials,
        verificationHeaders(freshToken),
      );
      if (error || !data || ('twoFactorRedirect' in data && data.twoFactorRedirect)) {
        setStep('recover');
        return;
      }
      await advance();
    } catch {
      if (!signup.current) setStep('recover');
      else {
        challenge.reset();
        setCode('');
        setProblem("We couldn't check the code. Try again or sign in if already confirmed.");
      }
    } finally {
      setBusy(false);
      verifying.current = false;
    }
  };

  const resend = async () => {
    if (busy || resending) return;
    setResending(true);
    setProblem(null);
    setNotice(null);
    try {
      const { error } = await authClient.emailOtp.sendVerificationOtp({
        email: email.trim(),
        type: 'email-verification',
      });
      if (error) setProblem(authProblem(error, "We couldn't send a new code. Try again shortly."));
      else {
        setCode('');
        setNotice('We sent a new code.');
      }
    } catch {
      setProblem("We couldn't send a new code. Try again shortly.");
    } finally {
      setResending(false);
    }
  };

  if (step === 'verified' || step === 'recover' || step === 'retry') {
    return (
      <SectionCard>
        <h1 className={flow.title}>Email confirmed</h1>
        <Message tone="good">
          Your email is verified.{step === 'verified' ? ' Taking you to your workspace…' : ''}
        </Message>
        {step === 'recover' && (
          <>
            <p className={ui.lead}>
              We couldn’t sign you in automatically. Sign in with your password to continue. You can
              reset it on the sign-in page.
            </p>
            <ButtonLink kind="main" href={`/account/sign-in${query}`}>
              Sign in
            </ButtonLink>
          </>
        )}
        {step === 'retry' && (
          <>
            <p className={ui.lead}>{problem}</p>
            <Button kind="main" onClick={() => void advance()}>
              Try again
            </Button>
          </>
        )}
      </SectionCard>
    );
  }

  if (step === 'code') {
    return (
      <SectionCard>
        <p className={ui.steps} data-confirm="">
          Step 2 of 2
        </p>
        <h1 className={flow.title}>Enter the code we emailed you</h1>
        <p className={ui.lead}>
          Enter the 6-digit code sent to <strong>{email.trim()}</strong>. It works for 10 minutes.
        </p>
        <form
          className={flow.stack}
          onSubmit={(event) => {
            event.preventDefault();
            void confirm(code);
          }}
          noValidate
        >
          {challenge.field}
          <CodeInput
            code={code}
            onChange={(value) => {
              if (busy || resending) return;
              setCode(value);
              if (value.length === 6) void confirm(value);
            }}
          />
          <p className={flow.small} role="status">
            {busy
              ? 'Checking your code…'
              : 'We’ll check the code automatically after the sixth digit.'}
          </p>
          {problem ? <Message tone="danger">{problem}</Message> : null}
          {notice ? <Message tone="good">{notice}</Message> : null}
          {problem && <Link href={`/account/sign-in${query}`}>Already confirmed? Sign in</Link>}
        </form>
        <div className={ui.resend}>
          <span>Check your spam folder or</span>
          <Button kind="quiet" busy={resending} disabled={busy} onClick={resend}>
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
          label="Affiliation"
          required
          maxLength={500}
          placeholder="University or organisation"
          autoComplete="organization"
          value={affiliation}
          onChange={(event) => setAffiliation(event.target.value)}
        />
        <PasswordInput create value={password} onChange={setPassword} />
        {problem ? <Message tone="danger">{problem}</Message> : null}
        {challenge.field}
        <Button kind="main" type="submit" disabled={!challenge.ready} busy={busy}>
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
  const challenge = useChallenge();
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
  const [resending, setResending] = useState(false);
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
    if (busy || !challenge.ready) return;
    setProblem(null);
    setBusy(true);
    const result = await authClient.signIn
      .email({ email: email.trim(), password }, verificationHeaders(challenge.token))
      .catch(() => null);
    challenge.reset();
    if (!result) {
      setBusy(false);
      setProblem('Check your connection and try again.');
      return;
    }
    const { data, error } = result;
    if (error) {
      setBusy(false);
      setProblem(
        error.status === 403 && error.code !== 'EMAIL_NOT_VERIFIED'
          ? 'Verification failed. Complete the security check and try again.'
          : error.status === 403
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
    if (busy || resending) return;
    setResending(true);
    setProblem(null);
    setNotice(null);
    try {
      if (await sendCode()) setNotice('We sent a new code.');
    } catch {
      setProblem("We couldn't send a new code. Try again shortly.");
    } finally {
      setResending(false);
    }
  };

  if (step === 'code') {
    return (
      <SectionCard>
        <h1 className={flow.title}>Enter the code we emailed you</h1>
        <p className={ui.lead}>
          Enter the 6-digit code sent to <strong>{email.trim()}</strong>. It works for 10 minutes.
        </p>
        <form className={flow.stack} onSubmit={confirm} noValidate>
          <CodeInput code={code} onChange={setCode} />
          <Choice
            label="Don't ask for a code on this device for 30 days"
            checked={trust}
            onChange={(event) => setTrust(event.target.checked)}
          />
          {problem ? <Message tone="danger">{problem}</Message> : null}
          {notice ? <Message tone="good">{notice}</Message> : null}
          <Button kind="main" type="submit" busy={busy} disabled={resending || code.length !== 6}>
            Sign in <Glyph name="Arrow" />
          </Button>
        </form>
        <div className={ui.resend}>
          <span>Check your spam folder or</span>
          <Button kind="quiet" busy={resending} disabled={busy} onClick={resend}>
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
        <Link className={ui.forgot} href={`/account/forgot-password${query}`}>
          Forgot your password?
        </Link>
        {problem ? <Message tone="danger">{problem}</Message> : null}
        {challenge.field}
        <Button kind="main" type="submit" disabled={!challenge.ready} busy={busy}>
          Sign in <Glyph name="Arrow" />
        </Button>
      </form>

      <p className={flow.text}>
        New here? <Link href={`/account/create${query}`}>Create an account</Link>
      </p>
    </SectionCard>
  );
}

// Reset emails contain only a token. Keep the return destination in this tab for the link's lifetime.
const RETURN_KEY = 'oc:recovery:return';
function rememberReturn(query: string) {
  try {
    if (query)
      sessionStorage.setItem(RETURN_KEY, JSON.stringify({ query, expires: Date.now() + 3600000 }));
    else sessionStorage.removeItem(RETURN_KEY);
  } catch {
    /* Recovery still works with storage disabled. */
  }
}

function readReturn() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(RETURN_KEY) ?? 'null');
    if (!saved || !(saved.expires > Date.now())) return '';
    const params = new URLSearchParams(saved.query);
    const submit = params.get('submit');
    if (isSubmitToken(submit)) return `?submit=${encodeURIComponent(submit)}`;
    const next = safeNext(params.get('next'));
    return next ? `?next=${encodeURIComponent(next)}` : '';
  } catch {
    return '';
  }
}

function BackToSignIn({ query }: { query: string }) {
  return (
    <Link className={ui.back} href={`/account/sign-in${query}`}>
      <Glyph name="Previous" size={16} /> Back to sign in
    </Link>
  );
}

function StatusHeading({ title, icon }: { title: string; icon: string }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
  }, [title]);
  return (
    <>
      <span className={ui.symbol}>
        <Glyph name={icon} size={26} />
      </span>
      <h1 ref={heading} tabIndex={-1} className={flow.title}>
        {title}
      </h1>
    </>
  );
}

/** Always give the same confirmation for registered and unknown addresses. */
export function ForgotPassword() {
  const query = useCarried(useSubmitToken());
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [resent, setResent] = useState(false);

  const send = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setProblem(null);
    setResent(false);
    setBusy(true);
    try {
      const { error } = await authClient.requestPasswordReset({
        email: email.trim(),
        redirectTo: `${window.location.origin}/account/reset-password`,
      });
      if (error?.status === 429) {
        setProblem(authProblem(error, ''));
        return;
      }
      if (error && (!error.status || error.status >= 500)) {
        setProblem("We couldn't request a link. Try again shortly.");
        return;
      }
      rememberReturn(query);
      setResent(sent);
      setSent(true);
    } catch {
      setProblem("We couldn't request a link. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <SectionCard>
      {sent ? (
        <>
          <StatusHeading icon="Messages" title="Check your email" />
          <p className={ui.lead}>
            If there’s an account for <strong>{email.trim()}</strong>, we’ve sent a link to reset
            your password. It works for one hour.
          </p>
        </>
      ) : (
        <>
          <p className={ui.steps}>Step 1 of 2</p>
          <h1 className={flow.title}>Forgot your password?</h1>
          <p className={ui.lead}>
            Enter your account email and we’ll send you a link to choose a new password.
          </p>
        </>
      )}
      <form className={flow.stack} onSubmit={send}>
        {!sent && (
          <TextField
            label="Email"
            placeholder="you@example.org"
            type="email"
            autoComplete="email"
            required
            readOnly={busy}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        )}
        {problem && <Message tone="danger">{problem}</Message>}
        {resent && (
          <Message tone="good">New link requested. Check your inbox and spam folder.</Message>
        )}
        <Button kind="main" type="submit" busy={busy}>
          {sent ? 'Send another link' : 'Email me a link'} <Glyph name="Arrow" />
        </Button>
        {sent && (
          <Button
            kind="quiet"
            disabled={busy}
            onClick={() => {
              setSent(false);
              setResent(false);
              setProblem(null);
            }}
          >
            Use a different email
          </Button>
        )}
      </form>
      <BackToSignIn query={query} />
    </SectionCard>
  );
}

export function ResetPassword() {
  const router = useRouter();
  const params = useSearchParams();
  const token = params.get('token')?.trim() ?? '';
  const [expired, setExpired] = useState(false);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  useEffect(() => {
    setQuery(readReturn());
  }, []);
  const invalid = expired || params.get('error') === 'INVALID_TOKEN';

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    if (password.length < 8 || password.length > 128) {
      setProblem('Choose a password between 8 and 128 characters.');
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      const { error } = await authClient.resetPassword({ newPassword: password, token });
      if (error) {
        if (error.code === 'INVALID_TOKEN') {
          setExpired(true);
          setPassword('');
        } else
          setProblem(
            error.status === 429
              ? authProblem(error, '')
              : "We couldn't save your password. Try again shortly.",
          );
        setBusy(false);
        return;
      }
      const destination = readReturn();
      rememberReturn('');
      router.replace(`/account/sign-in${destination}${destination ? '&' : '?'}reset=1`);
    } catch {
      setProblem("We couldn't save your password. Check your connection and try again.");
      setBusy(false);
    }
  };

  if (!token || invalid) {
    return (
      <SectionCard>
        <StatusHeading
          icon="Clock"
          title={invalid ? 'This link has expired' : 'This link is not complete'}
        />
        <p className={ui.lead}>
          {invalid
            ? 'This reset link has expired or was already used. Request a fresh link to continue.'
            : 'Open the full link in your email, or request a new one.'}
        </p>
        <div className={ui.retry}>
          <ButtonLink kind="main" href={`/account/forgot-password${query}`}>
            Ask for a new link <Glyph name="Arrow" />
          </ButtonLink>
        </div>
        <BackToSignIn query={query} />
      </SectionCard>
    );
  }
  return (
    <SectionCard>
      <p className={ui.steps} data-confirm="">
        Step 2 of 2
      </p>
      <h1 className={flow.title}>Choose a new password</h1>
      <p className={ui.lead}>
        Use at least 8 characters. Changing your password signs you out on every device.
      </p>
      <form className={flow.stack} onSubmit={save}>
        <PasswordInput create label="New password" value={password} onChange={setPassword} />
        {problem && <Message tone="danger">{problem}</Message>}
        <Button kind="main" type="submit" busy={busy}>
          Save the new password <Glyph name="Arrow" />
        </Button>
      </form>
      <BackToSignIn query={query} />
    </SectionCard>
  );
}
