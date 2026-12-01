'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import type { InboxItem, InboxKind } from '@openconferences/schemas';
import {
  Badge,
  Button,
  DataList,
  EmptyState,
  Message,
  PageHeader,
  QueueChips,
  SectionCard,
  Tabs,
  TextField,
  type Column,
} from '@/components';
import { api, expectStatus, problemText } from '@/lib/browser-api';
import { useConference } from '@/shell/conference-shell';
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

  const columns: Column<InboxItem>[] = [
    {
      key: 'update',
      heading: 'Update',
      cell: (item) => {
        const href = updateAddress(item, conference.id);
        return (
          <div>
            <div className={flow.strong}>
              {href ? <Link href={href}>{item.title}</Link> : item.title}
            </div>
            {item.subject ? <div className={flow.small}>{item.subject}</div> : null}
          </div>
        );
      },
    },
    { key: 'when', heading: 'When', cell: (item) => when(item.updatedAt) },
    {
      key: 'state',
      heading: 'State',
      cell: (item) =>
        item.unread ? <Badge tone="attention">Not read</Badge> : <Badge>Read</Badge>,
    },
    {
      key: 'action',
      heading: '',
      cell: (item) =>
        item.unread ? (
          <Button kind="quiet" busy={saving === item.id} onClick={() => void markRead(item)}>
            Mark as read
          </Button>
        ) : null,
    },
  ];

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
      <PageHeader title="Updates" lead={`What has happened in ${conference.name}.`}>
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
          <p className={shell.text}>{VIEWS[view].lead}</p>
          {wide ? (
            <div className={flow.spread}>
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
                disabled={loading || !observedAt || !items.some((item) => item.unread)}
                onClick={() => void markAllRead()}
              >
                Mark all as read
              </Button>
            </div>
          ) : null}
          {wide ? (
            <TextField
              label="Search updates"
              type="search"
              maxLength={200}
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
            />
          ) : null}
          {problem ? <Message tone="danger">{problem}</Message> : null}
          <DataList
            caption={VIEWS[view].label}
            columns={columns}
            rows={items}
            rowKey={(item) => `${item.id}:${item.version}`}
            loading={loading}
            empty={problem ? undefined : empty}
          />
          {nextCursor && !loading ? (
            <div className={shell.center}>
              <Button kind="second" onClick={() => void load(nextCursor)}>
                Show more
              </Button>
            </div>
          ) : null}
        </div>
      </SectionCard>
    </div>
  );
}
