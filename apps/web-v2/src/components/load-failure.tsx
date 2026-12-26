'use client';

import { Button, ButtonLink } from './buttons';
import { Interruption } from './interruption';
import { Recovery } from './recovery';
import { signInAddress } from '@/lib/sign-in-address';

export function AccessNotice({ children }: { children: string }) {
  return (
    <Recovery
      tone="attention"
      icon="access"
      title="Access restricted"
      action={<ButtonLink href="/">Go to Home</ButtonLink>}
    >
      {children}
    </Recovery>
  );
}

/** Only retry reads. A write may have succeeded even if the response was lost. */
export function LoadFailure({
  problem,
  statusCode,
  screen,
  reload,
}: {
  problem: string;
  statusCode?: number;
  screen?: string;
  reload: () => void;
}) {
  if (statusCode === 401) {
    const { pathname, search, hash } =
      typeof window === 'undefined' ? { pathname: '/', search: '', hash: '' } : window.location;
    return (
      <Recovery
        tone="attention"
        title="Sign in to continue"
        action={
          <ButtonLink kind="main" href={signInAddress(pathname + search + hash)}>
            Sign in
          </ButtonLink>
        }
      >
        Your session has ended. After signing in, you’ll return to this page.
      </Recovery>
    );
  }
  if (statusCode === 403) {
    const help =
      'Check that you’re using the account you were invited with. Ask the organiser if you need access.';
    return screen ? (
      <Interruption restricted label={screen} title="Access restricted">
        {help}
      </Interruption>
    ) : (
      <AccessNotice>{help}</AccessNotice>
    );
  }
  if (screen)
    return (
      <Interruption
        label={screen}
        title="This page couldn’t load"
        retry={
          <Button kind="main" onClick={reload}>
            Try again
          </Button>
        }
      >
        {problem}
      </Interruption>
    );
  return (
    <Recovery
      tone="danger"
      title="Unable to load this section"
      icon="retry"
      action={<Button onClick={reload}>Try again</Button>}
    >
      {problem}
    </Recovery>
  );
}
