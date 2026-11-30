'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { createContext, useContext, useEffect, type ReactNode } from 'react';
import type { z } from 'zod';
import type { conferenceSchema } from '@openconferences/schemas';
import { Button, EmptyState, ButtonLink, Message, NavMenu, SectionCard } from '@/components';
import { brandStyle } from '@/design/brand';
import { conferenceLook } from '@/design/look';
import { api, expectStatus } from '@/lib/browser-api';
import { useLoad } from '@/lib/use-load';
import { landingPath, navFor, rolesInWords } from './nav';
import { SignedIn, useMe, useSignOut } from './session';
import shell from './shell.module.css';

export type Conference = z.infer<typeof conferenceSchema>;

const ConferenceContext = createContext<Conference | null>(null);

/** The conference whose screens are being shown. */
export function useConference(): Conference {
  const conference = useContext(ConferenceContext);
  if (!conference) throw new Error('useConference needs a <ConferenceShell> above it');
  return conference;
}

interface Choice {
  id: string;
  name: string;
}

function Frame({ conferenceId, children }: { conferenceId: string; children: ReactNode }) {
  const me = useMe();
  const signOut = useSignOut();
  const router = useRouter();
  const pathname = usePathname();

  const loaded = useLoad(async () => {
    const result = await api.conferences.get({ params: { id: conferenceId } });
    if (result.status === 404) return null;
    const conference = expectStatus(result, 200, "We couldn't open this conference.");
    // The other conferences, for the switcher. The screen works without them.
    const dashboard = await api.auth.dashboard().catch(() => null);
    const choices = new Map<string, Choice>([[conference.id, conference]]);
    if (dashboard?.status === 200) {
      for (const item of [
        ...dashboard.body.organizerConferences,
        ...dashboard.body.reviewerConferences,
        ...dashboard.body.authorConferences,
      ])
        choices.set(item.id, { id: item.id, name: item.name });
    }
    return { conference, choices: [...choices.values()] };
  }, [conferenceId]);

  const bar = (switcher: ReactNode) => (
    <header className={shell.bar}>
      <div className={shell.barGroup}>
        <Link href="/" className={shell.home}>
          Home
        </Link>
        {switcher}
      </div>
      <div className={shell.barGroup}>
        <span className={shell.who}>{me.name}</span>
        <Button kind="quiet" onClick={() => void signOut()}>
          Sign out
        </Button>
      </div>
    </header>
  );

  if (loaded.state !== 'ready') {
    return (
      <div className={shell.frame}>
        {bar(null)}
        <main className={shell.main}>
          <div className={`${shell.column} ${shell.narrow}`}>
            {loaded.state === 'failed' ? (
              <Message tone="danger">{loaded.problem}</Message>
            ) : (
              <SectionCard>
                <p className={shell.text} role="status">
                  Opening the conference…
                </p>
              </SectionCard>
            )}
          </div>
        </main>
      </div>
    );
  }

  if (!loaded.data) {
    return (
      <div className={shell.frame}>
        {bar(null)}
        <main className={shell.main}>
          <div className={`${shell.column} ${shell.narrow}`}>
            <SectionCard>
              <EmptyState
                illustration="notFound"
                title="This conference isn't here"
                text="It may have been removed, or you may not be part of it."
              >
                <ButtonLink kind="main" href="/">
                  Go to Home
                </ButtonLink>
              </EmptyState>
            </SectionCard>
          </div>
        </main>
      </div>
    );
  }

  const { conference, choices } = loaded.data;
  const look = conferenceLook(conference.appearance);
  const groups = navFor(conference.id, conference.myRoles, conference.modules);
  const current = groups
    .flatMap((group) => group.entries)
    .map((entry) => entry.href)
    .filter((href) => pathname === href || pathname.startsWith(`${href}/`))
    .sort((a, b) => b.length - a.length)[0];

  const switcher =
    choices.length > 1 ? (
      <select
        className={shell.switcher}
        aria-label="Conference"
        value={conference.id}
        onChange={(event) => router.push(`/c/${event.target.value}`)}
      >
        {choices.map((choice) => (
          <option key={choice.id} value={choice.id}>
            {choice.name}
          </option>
        ))}
      </select>
    ) : null;

  return (
    <ConferenceContext.Provider value={conference}>
      <div
        className={shell.frame}
        data-style={look.style}
        data-theme={look.theme}
        style={look.brand ? brandStyle(look.brand) : undefined}
      >
        {bar(switcher)}
        <div className={shell.body}>
          <aside className={shell.side}>
            <div className={shell.conference}>
              <p className={shell.conferenceName}>{conference.name}</p>
              <p className={shell.roles}>{rolesInWords(conference.myRoles)}</p>
            </div>
            {groups.map((group) => (
              <div key={group.title ?? 'menu'}>
                {group.title ? <p className={shell.groupTitle}>{group.title}</p> : null}
                <NavMenu
                  label={group.title ?? 'Conference'}
                  entries={group.entries}
                  currentHref={current ?? ''}
                />
              </div>
            ))}
          </aside>
          <main className={shell.main}>{children}</main>
        </div>
      </div>
    </ConferenceContext.Provider>
  );
}

/** The frame around every screen inside one conference: top bar, menu, and the screen. */
export function ConferenceShell({
  conferenceId,
  children,
}: {
  conferenceId: string;
  children: ReactNode;
}) {
  return (
    <SignedIn>
      <Frame conferenceId={conferenceId}>{children}</Frame>
    </SignedIn>
  );
}

/** Sends someone who opens a conference's bare address to their first screen in it. */
export function ConferenceLanding() {
  const conference = useConference();
  const router = useRouter();
  const target = landingPath(conference.id, conference.myRoles, conference.modules);
  const pathname = usePathname();
  useEffect(() => {
    if (target && target !== pathname) router.replace(target);
  }, [target, pathname, router]);
  return (
    <div className={`${shell.column} ${shell.narrow}`}>
      <SectionCard>
        {target ? (
          <p className={shell.text} role="status">
            Opening…
          </p>
        ) : (
          <EmptyState
            illustration="startConference"
            title="Nothing to do here yet"
            text="The screens for your role in this conference are not built yet."
          />
        )}
      </SectionCard>
    </div>
  );
}
