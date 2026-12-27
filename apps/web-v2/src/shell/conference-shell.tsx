'use client';

import { Interruption } from '@/components/interruption';
import { LoadFailure } from '@/components/load-failure';
import { usePathname, useRouter } from 'next/navigation';
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { z } from 'zod';
import type { conferenceSchema } from '@openconferences/schemas';
import { Message, EmptyState, ButtonLink, NavMenu, SectionCard, Loading } from '@/components';
import { brandStyle } from '@/design/brand';
import { conferenceLook } from '@/design/look';
import { api, expectStatus } from '@/lib/browser-api';
import { useLoad } from '@/lib/use-load';
import { RUNS_REVIEWS, landingPath, navFor, rolesInWords, type Role } from './nav';
import { ScreenLoading } from './screen-loading';
import { SignedIn } from './session';
import { TopBar, UpdatesBell } from './top-bar';
import { Overview } from '@/running/overview';
import { Workspace, useWorkspaceMode } from './workspace';
import { THEMES } from '@/design/themes';
import shell from './shell.module.css';

export type Conference = z.infer<typeof conferenceSchema>;

const ConferenceContext = createContext<Conference | null>(null);
const UpdatesContext = createContext<() => void>(() => {});
export function useRefreshUpdates() {
  return useContext(UpdatesContext);
}

const RefreshContext = createContext<() => void>(() => {});

/** Asks for the conference again, after a change that alters the menu, the dates or the look. */
export function useRefreshConference(): () => void {
  return useContext(RefreshContext);
}

/** The conference whose screens are being shown. */
export function useConference(): Conference {
  const conference = useContext(ConferenceContext);
  if (!conference) throw new Error('useConference needs a <ConferenceShell> above it');
  return conference;
}

/** How long a pressed menu entry's screen may take before a skeleton stands in for it. */
const SKELETON_AFTER_MS = 150;

interface Choice {
  id: string;
  name: string;
}

function Frame({ conferenceId, children }: { conferenceId: string; children: ReactNode }) {
  const [override, setOverride] = useWorkspaceMode();
  const router = useRouter();
  const pathname = usePathname();

  const loaded = useLoad(
    async () => {
      const result = await api.conferences.get({ params: { id: conferenceId } });
      if (result.status === 404) return null;
      return { conference: expectStatus(result, 200, "We couldn't open this conference.") };
    },
    [conferenceId],
    { remember: 'conference' },
  );

  // The other conferences, for the switcher. Asked for alongside the
  // conference, not after it: no screen waits for this list.
  const others = useLoad(
    async (): Promise<Choice[]> => {
      const dashboard = await api.auth.dashboard().catch(() => null);
      if (dashboard?.status !== 200) return [];
      return [
        ...dashboard.body.organizerConferences,
        ...dashboard.body.reviewerConferences,
        ...dashboard.body.authorConferences,
      ].map((item) => ({ id: item.id, name: item.name }));
    },
    [],
    { remember: 'conference-switcher' },
  );

  // The bell's count. The API counts updates only for the people who run
  // reviews; for everyone else the bell opens Updates without a number. It is
  // asked for again when the person moves to another screen.
  const counts =
    loaded.data?.conference.myRoles.some((role) => RUNS_REVIEWS.includes(role as Role)) ?? false;
  const updates = useLoad(async () => {
    if (!counts) return 0;
    const result = await api.messaging.countConferenceUpdates({
      params: { id: conferenceId },
      query: {},
    });
    return result.status === 200 ? result.body.unreadCount : 0;
  }, [conferenceId, pathname, counts]);

  // The menu entry that was just pressed, and the address it was pressed on.
  // The entry is marked at once, so the press is seen to register. If its
  // screen has not arrived a moment later, a skeleton takes the old screen's
  // place; a screen that arrives sooner simply appears, with no skeleton in
  // between. (A skeleton shown through React's own loading boundary would stay
  // up for at least 300 ms once shown, which made every quick screen slow.)
  const [pressed, setPressed] = useState<{ href: string; from: string } | null>(null);
  const [slow, setSlow] = useState(false);
  // It counts only until the address changes, which is when its screen is in.
  const opening = pressed && pressed.from === pathname ? pressed.href : null;
  useEffect(() => {
    setSlow(false);
    if (!opening) return;
    const timer = window.setTimeout(() => setSlow(true), SKELETON_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, [opening]);

  const bar = (switcher: ReactNode) => (
    <TopBar
      switcher={switcher}
      bell={<UpdatesBell href={`/c/${conferenceId}/updates`} unread={updates.data ?? 0} />}
    />
  );

  if (loaded.state !== 'ready') {
    return (
      <div
        className={shell.frame}
        data-workspace=""
        data-theme={override ? 'sagenight' : 'sage'}
        data-style="soft"
      >
        {bar(null)}
        <main className={shell.main}>
          <div className={`${shell.column} ${shell.narrow}`}>
            {loaded.state === 'failed' ? (
              <LoadFailure screen="Conference workspace" {...loaded} />
            ) : (
              <Loading label="Opening the conference" shape="page" />
            )}
          </div>
        </main>
      </div>
    );
  }

  if (!loaded.data) {
    return (
      <div
        className={shell.frame}
        data-workspace=""
        data-theme={override ? 'sagenight' : 'sage'}
        data-style="soft"
      >
        {bar(null)}
        <main className={shell.main}>
          <div className={`${shell.column} ${shell.narrow}`}>
            <Interruption title="This conference isn't here" label="Conference unavailable">
              It may have been removed, or you may not be part of it. Check your invitation or ask
              the organiser for help.
            </Interruption>
          </div>
        </main>
      </div>
    );
  }

  const { conference } = loaded.data;
  const choices = [
    ...new Map<string, Choice>([
      [conference.id, conference],
      ...(others.data ?? []).map((choice): [string, Choice] => [choice.id, choice]),
    ]).values(),
  ];
  const saved = conferenceLook(conference.appearance);
  const dark = override ?? THEMES[saved.theme].dark;
  const look =
    dark === THEMES[saved.theme].dark
      ? saved
      : conferenceLook({ ...conference.appearance, theme: dark ? 'sagenight' : 'sage' });
  // "Submit a paper" is offered only while submissions are open.
  const submitHref = `/c/${conference.id}/submit`;
  const groups = navFor(conference.id, conference.myRoles, conference.modules)
    .map((group) => ({
      ...group,
      entries: group.entries.filter(
        (entry) => entry.href !== submitHref || conference.status === 'CFP_OPEN',
      ),
    }))
    .filter((group) => group.entries.length > 0);
  const hrefs = groups.flatMap((group) => group.entries).map((entry) => entry.href);
  const home = `/c/${conference.id}`;
  // The menu item the screen belongs to: the longest address it sits under.
  // Overview is the conference's own address, so it only matches exactly. A
  // paper page belongs to My papers for its author and to Submissions otherwise.
  const current =
    hrefs
      .filter((href) =>
        href === home ? pathname === home : pathname === href || pathname.startsWith(`${href}/`),
      )
      .sort((a, b) => b.length - a.length)[0] ??
    (pathname.startsWith(`${home}/papers/`)
      ? hrefs.find((href) => href === `${home}/submissions`)
      : undefined);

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
    <RefreshContext.Provider value={loaded.reload}>
      <ConferenceContext.Provider value={conference}>
        <div
          className={shell.frame}
          data-workspace=""
          data-branded={look.brand ? '' : undefined}
          data-style={look.style}
          data-theme={look.theme}
          style={look.brand ? brandStyle(look.brand) : undefined}
        >
          <UpdatesContext.Provider value={updates.reload}>
            <Workspace
              links={[
                ...groups.flatMap((group) => group.entries),
                { href: home + '/updates', label: 'Updates' },
                { href: '/account', label: 'My account' },
                { href: '/', label: 'Home' },
              ]}
              current={
                groups.flatMap((group) => group.entries).find((link) => link.href === current)
                  ?.label ?? (pathname === home + '/updates' ? 'Updates' : 'Conference')
              }
              conference={conference.name}
              conferenceSlug={conference.slug}
              role={rolesInWords(conference.myRoles)}
              switcher={switcher}
              bell={<UpdatesBell href={home + '/updates'} unread={updates.data ?? 0} />}
              dark={dark}
              toggle={() => setOverride(!dark)}
              menu={
                <>
                  {groups.map((group) => (
                    <div key={group.title ?? 'menu'}>
                      <p className={shell.groupTitle}>{group.title ?? 'Conference'}</p>
                      <NavMenu
                        label={group.title ?? 'Conference'}
                        entries={group.entries}
                        currentHref={opening ?? current ?? ''}
                        onNavigate={(href) => {
                          if (href !== pathname) setPressed({ href, from: pathname });
                        }}
                      />
                    </div>
                  ))}
                </>
              }
            >
              {(conference.status === 'COMPLETED' || conference.status === 'ARCHIVED') && (
                <Message tone="attention">
                  {conference.status === 'ARCHIVED' ? 'Archived' : 'Completed'} · This conference is
                  closed for changes. Records and payment recovery remain available.
                </Message>
              )}
              {opening && slow ? <ScreenLoading href={opening} /> : children}
            </Workspace>
          </UpdatesContext.Provider>
        </div>
      </ConferenceContext.Provider>
    </RefreshContext.Provider>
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
  // For the people who run reviews, the conference's own address is their Overview.
  if (target === pathname) return <Overview />;
  return (
    <div className={`${shell.column} ${shell.narrow}`}>
      <SectionCard>
        {target ? (
          <Loading label="Opening" shape="lines" count={4} />
        ) : (
          <EmptyState
            illustration="startConference"
            title="Nothing to do here yet"
            text="Ask the organiser to check your role if you expected a workspace here."
          >
            <ButtonLink href="/">Go to Home</ButtonLink>
          </EmptyState>
        )}
      </SectionCard>
    </div>
  );
}
