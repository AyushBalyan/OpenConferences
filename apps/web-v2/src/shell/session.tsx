'use client';

import { usePathname, useRouter } from 'next/navigation';
import { createContext, useContext, type ReactNode } from 'react';
import { Message, SectionCard } from '@/components';
import { authClient } from '@/lib/auth';
import { api, expectStatus } from '@/lib/browser-api';
import { useLoad } from '@/lib/use-load';
import shell from './shell.module.css';

export interface Me {
  id: string;
  name: string;
  email: string;
}

const MeContext = createContext<Me | null>(null);

/** The signed-in person. Only screens inside <SignedIn> may call this. */
export function useMe(): Me {
  const me = useContext(MeContext);
  if (!me) throw new Error('useMe needs a <SignedIn> above it');
  return me;
}

/** Sign-in for someone who was on their way to `path`; they are returned there afterwards. */
export function signInAddress(path: string): string {
  return `/account/sign-in?next=${encodeURIComponent(path)}`;
}

/**
 * The gate in front of every signed-in screen. Someone who is not signed in
 * is sent to sign in and brought back to the address they asked for.
 */
export function SignedIn({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const me = useLoad(async (): Promise<Me | null> => {
    const result = await api.auth.me();
    if (result.status === 401) {
      router.replace(signInAddress(`${pathname}${window.location.search}`));
      return null;
    }
    const profile = expectStatus(result, 200, "We couldn't check who is signed in.");
    return { id: profile.id, name: profile.name, email: profile.email };
  }, []);

  if (me.state === 'failed') {
    return (
      <div className={shell.frame}>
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
      <div className={shell.frame}>
        <div className={shell.main}>
          <div className={`${shell.column} ${shell.narrow}`}>
            <SectionCard>
              <p className={shell.text} role="status">
                Opening…
              </p>
            </SectionCard>
          </div>
        </div>
      </div>
    );
  }
  return <MeContext.Provider value={me.data}>{children}</MeContext.Provider>;
}

/** Signs out on this device and goes to the sign-in page. */
export function useSignOut(): () => Promise<void> {
  const router = useRouter();
  return async () => {
    await authClient.signOut().catch(() => undefined);
    router.replace('/account/sign-in');
  };
}
