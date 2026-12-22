'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import type { InboxItem, InboxKind } from '@openconferences/schemas';
import {
  Badge,
  Button,
  Loading,
  EmptyState,
  Message,
  PageHeader,
  QueueChips,
  SectionCard,
  Tabs,
} from '@/components';
import { api, expectStatus, problemText } from '@/lib/browser-api';
import list from '@/running/work-list.module.css';
import { ListSearch } from '@/running/work-list';
import { Glyph } from '@/components/glyph';
import s from '@/shell/personal.module.css';
import { useConference, useRefreshUpdates } from '@/shell/conference-shell';
import { RUNS_REVIEWS, type Role } from '@/shell/nav';
import shell from '@/shell/shell.module.css';
import flow from '@/flow/flow.module.css';

type View = 'activity' | 'invitations' | 'reviews' | 'responses';

const VIEWS: Record<View, { label: string; lead: string; kind: InboxKind }> = {
  activity: {
    label: 'Conference activity',
    lead: 'New submissions and review activity across the conference.',
    kind: 'CONFERENCE',
  },
  invitations: {
    label: 'Reviewer invitations',
    lead: 'Reviewers who accepted or declined an invitation.',
    kind: 'CONFERENCE',
  },
  reviews: {
    label: 'Reviews of my papers',
    lead: 'Reviews that were released to you as an author.',
    kind: 'REVIEW',
  },
  responses: {
    label: 'Author responses',
    lead: 'Responses from authors of papers you reviewed.',
    kind: 'REBUTTAL',
  },
};

/** The views a person has, from their roles. Someone with no role yet still sees their own two. */
export function viewsFor(roles: ReadonlyArray<string>): View[] {
  const views: View[] = [];
  if (roles.some((role) => RUNS_REVIEWS.includes(role as Role)))
    views.push('activity', 'invitations');
  if (roles.includes('AUTHOR')) views.push('reviews');
  if (roles.includes('REVIEWER')) views.push('responses');
  return views.length > 0 ? views : ['reviews', 'responses'];
}

/**
 * Where an update leads in the new app. Only the author's paper page exists so
 * far; the others gain an address as their screens are built.
 */
export function updateAddress(item: InboxItem, conferenceId: string): string | null {
  return item.kind === 'REVIEW' && item.paperId
    ? `/c/${conferenceId}/papers/${item.paperId}`
    : null;
}

function when(iso: string): string {
  return new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

/** Updates: what has happened in the conference, opened from the bell. */
export function Updates() {
  const conference = useConference();
  const refreshUpdates = useRefreshUpdates();
  const views = viewsFor(conference.myRoles);
  const [chosen, setChosen] = useState<View | null>(null);
  const view = chosen && views.includes(chosen) ? chosen : views[0]!;
  const { kind } = VIEWS[view];
  const wide = kind === 'CONFERENCE';

  const [response, setResponse] = useState<'ALL' | 'ACCEPTED' | 'DECLINED'>('ALL');
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [typed, setTyped] = useState('');
  const [search, setSearch] = useState('');
  const [turn, setTurn] = useState(0);

  const [items, setItems] = useState<InboxItem[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [observedAt, setObservedAt] = useState<string | undefined>();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const filters = wide
    ? {
        category: view === 'invitations' ? ('INVITATIONS' as const) : ('ACTIVITY' as const),
        ...(view === 'invitations' && response !== 'ALL' ? { response } : {}),
        ...(search ? { q: search } : {}),
      }
    : {};
  const key = JSON.stringify([conference.id, view, response, search, unreadOnly, turn]);
  const current = useRef(key);
  current.current = key;

  // What is typed is searched for a moment after the typing stops.
  useEffect(() => {
    const timer = setTimeout(() => setSearch(typed.trim()), 300);
    return () => clearTimeout(timer);
  }, [typed]);

  const load = async (cursor?: string) => {
    const asked = current.current;
    setLoading(true);
    try {
      const page = expectStatus(
        await api.messaging.listInbox({
          params: { id: conference.id },
          query: {
            kind,
            ...(cursor ? { cursor } : {}),
            ...filters,
            ...(wide && unreadOnly ? { unread: 'true' as const } : {}),
          },
        }),
        200,
        "We couldn't load the updates. Try Refresh.",
      );
      if (current.current !== asked) return;
      setItems((before) => (cursor ? [...before, ...page.data] : page.data));
      setNextCursor(page.nextCursor);
      setObservedAt(page.observedAt);
      setProblem(null);
    } catch (error) {
      if (current.current === asked)
        setProblem(problemText(error, "We couldn't load the updates. Try Refresh."));
    }
    if (current.current === asked) setLoading(false);
  };

  // The effect below loads again whenever `key` changes; it reaches the
  // newest `load` through this ref, as `useLoad` does.
  const latestLoad = useRef(load);
  latestLoad.current = load;
  useEffect(() => {
    setItems([]);
    setNextCursor(null);
    void latestLoad.current();
  }, [key]);

  const markRead = async (item: InboxItem) => {
    setSaving(item.id);
    try {
      expectStatus(
        await api.messaging.readInbox({
          params: { id: conference.id },
          body: { kind: item.kind, sourceId: item.id, version: item.version },
        }),
        200,
        "We couldn't mark this as read. Try again.",
      );
      refreshUpdates();
      setItems((rows) =>
        rows
          .map((row) => (row.id === item.id ? { ...row, unread: false } : row))
          .filter((row) => !unreadOnly || row.unread),
      );
      setProblem(null);
    } catch (error) {
      setProblem(problemText(error, "We couldn't mark this as read. Try again."));
    }
    setSaving(null);
  };

  const markAllRead = async () => {
    if (!observedAt) return;
    setSaving('all');
    try {
      expectStatus(
        await api.messaging.readAllConferenceUpdates({
          params: { id: conference.id },
          body: { before: observedAt, ...filters },
        }),
        200,
        "We couldn't mark these as read. Try again.",
      );
      refreshUpdates();
      setTurn((value) => value + 1);
    } catch (error) {
      setProblem(problemText(error, "We couldn't mark these as read. Try again."));
    }
    setSaving(null);
  };

  const choose = (next: View) => {
    setChosen(next);
    setResponse('ALL');
    setUnreadOnly(false);
    setTyped('');
    setSearch('');
  };

  const more = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const target = more.current;
    if (!target || !nextCursor || loading || problem || typeof IntersectionObserver === 'undefined')
      return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          observer.disconnect();
          void latestLoad.current(nextCursor);
        }
      },
      { rootMargin: '180px' },
    );
    observer.observe(target);
    return () => observer.disconnect();
  }, [nextCursor, loading, problem]);

  const empty = unreadOnly ? (
    <EmptyState
      illustration="allDone"
      title="You're all caught up"
      text="Nothing in this view is waiting to be read."
    />
  ) : search ? (
    <EmptyState
      illustration="noResults"
      title="No updates match"
      text="Try a different name or phrase."
    />
  ) : (
    <EmptyState
      illustration="noMessages"
      title="No updates yet"
      text={
        view === 'invitations'
          ? 'When a reviewer accepts or declines an invitation, it appears here.'
          : view === 'activity'
            ? 'New submissions and review activity appear here.'
            : view === 'reviews'
              ? 'When reviews of your papers are released, they appear here.'
              : 'When an author responds to your review, it appears here.'
      }
    />
  );

  return (
    <div className={shell.column}>
      <PageHeader title="Updates" lead={VIEWS[view].lead}>
        <Button kind="second" busy={loading} onClick={() => setTurn((value) => value + 1)}>
          Refresh
        </Button>
      </PageHeader>
      {views.length > 1 ? (
        <Tabs
          label="Kind of update"
          options={views.map((item) => ({ key: item, label: VIEWS[item].label }))}
          current={view}
          onChange={choose}
        />
      ) : null}
      <SectionCard title={VIEWS[view].label}>
        <div className={flow.stack}>
          {wide ? (
            <div className={list.filters}>
              <div className={flow.row}>
                <QueueChips
                  label="Show"
                  options={[
                    { key: 'all', label: 'All' },
                    { key: 'unread', label: 'Not read' },
                  ]}
                  current={unreadOnly ? 'unread' : 'all'}
                  onChange={(next) => setUnreadOnly(next === 'unread')}
                />
                {view === 'invitations' ? (
                  <QueueChips
                    label="Answer"
                    options={[
                      { key: 'ALL', label: 'Any answer' },
                      { key: 'ACCEPTED', label: 'Accepted' },
                      { key: 'DECLINED', label: 'Declined' },
                    ]}
                    current={response}
                    onChange={setResponse}
                  />
                ) : null}
              </div>
              <Button
                kind="quiet"
                busy={saving === 'all'}
                disabled={
                  saving !== null || loading || !observedAt || !items.some((item) => item.unread)
                }
                onClick={() => void markAllRead()}
              >
                Mark all as read
              </Button>
            </div>
          ) : null}
          {wide ? <ListSearch label="Search updates" value={typed} onChange={setTyped} /> : null}
          {problem && <Message tone="danger">{problem}</Message>}
          {!loading && !problem && !items.length && !nextCursor && empty}
          <ul className={s.feed} aria-label={VIEWS[view].label} aria-busy={loading}>
            {items.map((item) => {
              const href = updateAddress(item, conference.id);
              return (
                <li key={item.id + ':' + item.version} data-unread={item.unread}>
                  <span className={s.symbol}>
                    <Glyph
                      name={
                        {
                          activity: 'Submissions',
                          invitations: 'People',
                          reviews: 'Reviews',
                          responses: 'Messages',
                        }[view]
                      }
                    />
                  </span>
                  <div className={s.name}>
                    <strong>{href ? <Link href={href}>{item.title}</Link> : item.title}</strong>
                    {item.subject && <span>{item.subject}</span>}
                    <time dateTime={item.updatedAt}>{when(item.updatedAt)}</time>
                  </div>
                  <div className={s.actions}>
                    {item.unread ? (
                      <>
                        <Badge tone="attention">Not read</Badge>
                        <Button
                          kind="quiet"
                          busy={saving === item.id}
                          disabled={saving !== null}
                          onClick={() => void markRead(item)}
                        >
                          Mark as read
                        </Button>
                      </>
                    ) : (
                      <Badge>Read</Badge>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
          {loading && <Loading label="Loading updates" shape="lines" count={3} />}
          {nextCursor && (
            <div ref={more}>
              <Button kind="second" busy={loading} onClick={() => void load(nextCursor)}>
                Show more
              </Button>
            </div>
          )}
        </div>
      </SectionCard>
    </div>
  );
}
