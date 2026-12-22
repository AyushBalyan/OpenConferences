'use client';

import { usePathname, useRouter } from 'next/navigation';
import { createContext, useContext, type ReactNode } from 'react';
import { Message, Loading } from '@/components';
import { authClient } from '@/lib/auth';
import { api, expectStatus } from '@/lib/browser-api';
import { useLoad } from '@/lib/use-load';
import shell from './shell.module.css';

export interface Me {
  id: string;
  name: string;
  email: string;
  affiliation: string;
  researchFields: string[];
  /** False for someone who joined from an invitation and has not chosen a password yet. */
  hasPassword: boolean;
  /** Whether a code is emailed at every sign-in. */
  signInCodes: boolean;
  /** True for a chair, an organiser or an organisation admin: codes cannot be switched off. */
  signInCodesRequired: boolean;
}

/** The API's profile, as the screens use it. */
export function toMe(profile: {
  id: string;
  name: string;
  email: string;
  affiliation?: string | null;
  researchFields?: string[];
  hasPassword: boolean;
  twoFactorEnabled?: boolean | null;
  signInCodesRequired?: boolean;
}): Me {
  return {
    id: profile.id,
    name: profile.name,
    email: profile.email,
    affiliation: profile.affiliation ?? '',
    researchFields: profile.researchFields ?? [],
    hasPassword: profile.hasPassword,
    signInCodes: profile.twoFactorEnabled === true,
    signInCodesRequired: profile.signInCodesRequired === true,
  };
}

const MeContext = createContext<Me | null>(null);
const RefreshContext = createContext<() => void>(() => undefined);

/** The signed-in person. Only screens inside <SignedIn> may call this. */
export function useMe(): Me {
  const me = useContext(MeContext);
  if (!me) throw new Error('useMe needs a <SignedIn> above it');
  return me;
}

/** Asks the API again who is signed in, after the person changed their own details. */
export function useRefreshMe(): () => void {
  return useContext(RefreshContext);
}

/** Sign-in for someone who was on their way to `path`; they are returned there afterwards. */
export function signInAddress(path: string): string {
  return `/account/sign-in?next=${encodeURIComponent(path)}`;
}

/**
 * The gate in front of every signed-in screen. Someone who is not signed in
 * is sent to sign in and brought back to the address they asked for.
 */
export function SignedIn({ children, guest }: { children: ReactNode; guest?: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const me = useLoad(async (): Promise<Me | null> => {
    const result = await api.auth.me();
    if (result.status === 401) {
      // The part after "#" names a section of the page, as links in emails do.
      if (!guest)
        router.replace(
          signInAddress(`${pathname}${window.location.search}${window.location.hash}`),
        );
      return null;
    }
    const profile = expectStatus(result, 200, "We couldn't check who is signed in.");
    return toMe(profile);
  }, []);

  if (guest && me.state === 'ready' && !me.data) return guest;
  if (me.state === 'failed') {
    return (
      <div className={shell.frame} data-workspace="" data-theme="sage" data-style="soft">
        <div className={shell.main}>
          <div className={`${shell.column} ${shell.narrow}`}>
            <Message tone="danger">{me.problem}</Message>
          </div>
        </div>
      </div>
    );
  }
  if (me.state === 'loading' || !me.data) {
    return (
      <div className={shell.frame} data-workspace="" data-theme="sage" data-style="soft">
        <div className={shell.main}>
          <div className={`${shell.column} ${shell.narrow}`}>
            <Loading label="Opening" shape="page" />
          </div>
        </div>
      </div>
    );
  }
  return (
    <RefreshContext.Provider value={me.reload}>
      <MeContext.Provider value={me.data}>{children}</MeContext.Provider>
    </RefreshContext.Provider>
  );
}

/** Signs out on this device and goes to the sign-in page. */
export function useSignOut(): () => Promise<void> {
  const router = useRouter();
  return async () => {
    await authClient.signOut().catch(() => undefined);
    router.replace('/account/sign-in');
  };
}
