'use client';

import { useState } from 'react';
import type { z } from 'zod';
import type { auditLogEntrySchema } from '@openconferences/schemas';
import {
  DataList,
  EmptyState,
  Button,
  SelectField,
  Message,
  SidePanel,
  type Column,
  SheetHeading,
} from '@/components';
import { api, expectStatus, PAGE_SIZE, problemText } from '@/lib/browser-api';
import { actionInWords, auditFields } from '@/lib/integrations';
import { useLoad } from '@/lib/use-load';
import { useConference } from '@/shell/conference-shell';
import flow from '@/flow/flow.module.css';
import work from '@/running/work-list.module.css';
import s from './access.module.css';
import { RowAction, SummaryCards, ListSearch } from '@/running/work-list';
import styles from '@/running/running.module.css';

type Entry = z.infer<typeof auditLogEntrySchema>;

function when(iso: string, timeZone: string | null): string {
  try {
    return new Intl.DateTimeFormat(undefined, {
      dateStyle: 'medium',
      timeStyle: 'short',
      ...(timeZone ? { timeZone } : {}),
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

/** The audit log: what was changed in the conference, by whom and when. Nothing here can be edited. */
export function AuditLog() {
  const conference = useConference();
  const id = conference.id;
  const timeZone = conference.timeZone ?? null;
  const [more, setMore] = useState<Entry[]>([]);
  const [nextPage, setNextPage] = useState<string | null | undefined>(undefined);
  const [search, setSearch] = useState('');
  const [entity, setEntity] = useState('');
  const [period, setPeriod] = useState('all');
  const [group, setGroup] = useState('All events');
  const [openId, setOpenId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const page = async (after?: string) =>
    expectStatus(
      await api.conferences.listAuditLogs({
        params: { id },
        query: { limit: 50, ...(after ? { cursor: after } : {}) },
      }),
      200,
      "We couldn't load the audit log.",
    );
  const loaded = useLoad(async () => {
    const [first, members] = await Promise.all([
      page(),
      // Names for the people who acted. The log is readable without them.
      api.conferences
        .listMembers({ params: { id }, query: { limit: PAGE_SIZE } })
        .then((answer) => (answer.status === 200 ? answer.body.data : []))
        .catch(() => []),
    ]);

    return {
      entries: first.data,
      cursor: first.nextCursor,
      names: new Map(members.map((member) => [member.userId, member.name])),
    };
  }, [id]);

  const cursor = nextPage === undefined ? loaded.data?.cursor : nextPage;
  const rows = [...(loaded.data?.entries ?? []), ...more];
  const who = (entry: Entry) =>
    entry.actorUserId
      ? (loaded.data?.names.get(entry.actorUserId) ?? 'Unknown member')
      : 'The system';
  const chosen = rows.find((row) => row.id === openId) ?? null;

  const showMore = async () => {
    if (busy || !cursor) return;
    setBusy(true);
    setProblem(null);
    try {
      const next = await page(cursor);
      setMore((previous) => [...previous, ...next.data]);
      setNextPage(next.nextCursor);
    } catch (error) {
      setProblem(problemText(error, "We couldn't load more of the audit log."));
    }
    setBusy(false);
  };

  const groups = [
    { label: 'All events', detail: 'Loaded history', icon: 'Clock', test: () => true },
    {
      label: 'By members',
      detail: 'Account activity',
      icon: 'People',
      test: (row: Entry) => !!row.actorUserId,
    },
    {
      label: 'By system',
      detail: 'Automated activity',
      icon: 'Settings',
      test: (row: Entry) => !row.actorUserId,
    },
    {
      label: 'Integrations',
      detail: 'Connections and keys',
      icon: 'Overview',
      test: (row: Entry) =>
        /^integration/i.test(row.action) || /^(api)?integration/i.test(row.entity),
    },
  ];
  const cards = groups.map((item) => ({
    ...item,
    count: rows.filter(item.test).length,
    active: group === item.label,
    select: () => setGroup(item.label),
  }));
  const entities = [...new Set(rows.map((row) => row.entity))].sort();
  const query = search.trim().toLowerCase();
  const since = period === 'all' ? 0 : Date.now() - Number(period) * 86400000;
  const active = groups.find((item) => item.label === group)!;
  const filtered = rows.filter(
    (row) =>
      active.test(row) &&
      (!entity || row.entity === entity) &&
      Date.parse(row.createdAt) >= since &&
      [
        row.action,
        actionInWords(row.action),
        row.entity,
        actionInWords(row.entity),
        row.entityId,
        row.actorUserId,
        who(row),
        row.id,
      ].some((value) => value?.toLowerCase().includes(query)),
  );
  const reset = () => {
    setSearch('');
    setEntity('');
    setPeriod('all');
    setGroup('All events');
  };
  const limited = group !== 'All events' || !!entity || !!query || period !== 'all';
  const details = auditFields(chosen?.diff ?? null);
  const columns: Column<Entry>[] = [
    {
      key: 'what',
      heading: 'What happened',
      cell: (row) => (
        <span className={styles.cell}>
          <span className={flow.strong}>{actionInWords(row.action)}</span>
          <span className={flow.small}>By {who(row)}</span>
        </span>
      ),
    },
    {
      key: 'entity',
      heading: 'Record',
      cell: (row) => <span className={s.tag}>{actionInWords(row.entity)}</span>,
    },
    {
      key: 'when',
      heading: 'When',
      cell: (row) => <span className={flow.small}>{when(row.createdAt, timeZone)}</span>,
    },
    { key: 'action', heading: '', cell: () => <RowAction label="Details" /> },
  ];

  if (loaded.state === 'failed')
    return (
      <Message tone="danger">
        {loaded.problem} <Button onClick={loaded.reload}>Retry</Button>
      </Message>
    );
  return (
    <div className={s.workspace}>
      <SummaryCards cards={cards} loading={loaded.state === 'loading'} />
      <div className={work.controls + ' ' + s.tools}>
        <ListSearch
          label="Search audit log"
          placeholder="Search actions, people or IDs"
          value={search}
          onChange={setSearch}
        />
        <SelectField
          label="Record type"
          value={entity}
          onChange={(event) => setEntity(event.target.value)}
        >
          <option value="">All records</option>
          {entities.map((value) => (
            <option key={value} value={value}>
              {actionInWords(value)}
            </option>
          ))}
        </SelectField>
        <SelectField
          label="Time range"
          value={period}
          onChange={(event) => setPeriod(event.target.value)}
        >
          <option value="all">Any time</option>
          <option value="1">Last 24 hours</option>
          <option value="7">Last 7 days</option>
          <option value="30">Last 30 days</option>
        </SelectField>
        {limited ? (
          <Button kind="quiet" onClick={reset}>
            Clear filters
          </Button>
        ) : null}
      </div>
      <div className={s.meta}>
        <span role="status">
          {loaded.state === 'loading'
            ? 'Loading history…'
            : `${filtered.length} of ${rows.length} loaded events`}
        </span>
        <span>Newest first · {timeZone ?? 'Local time'}</span>
      </div>
      {problem ? <Message tone="danger">{problem}</Message> : null}
      <div className={work.list + ' ' + s.table}>
        <DataList
          caption="Audit log"
          columns={columns}
          rows={filtered}
          rowKey={(row) => row.id}
          selectedKey={openId}
          onSelect={(row) => setOpenId(row.id)}
          loading={loaded.state === 'loading'}
          hasMore={!!cursor && !limited && !problem}
          onReachEnd={() => void showMore()}
          empty={
            rows.length ? (
              <div className={s.empty}>
                <strong>No matching events in the loaded history</strong>
                <p>
                  {cursor
                    ? 'Load older events or adjust your filters.'
                    : 'Try another action, name or date range.'}
                </p>
              </div>
            ) : (
              <EmptyState
                illustration="allDone"
                title="Nothing recorded yet"
                text="Changes appear here as they are made."
              />
            )
          }
        />
      </div>
      {cursor && (limited || problem) ? (
        <div className={s.more}>
          <Button busy={busy} onClick={() => void showMore()}>
            {problem ? 'Retry' : 'Load older events'}
          </Button>
        </div>
      ) : null}
      {chosen ? (
        <SidePanel
          key={chosen.id}
          title={actionInWords(chosen.action)}
          kicker="Audit event"
          onClose={() => setOpenId(null)}
        >
          <div className={s.sheet}>
            <div className={s.info}>
              <strong>By {who(chosen)}</strong>
              <p>
                {when(chosen.createdAt, timeZone)} · {timeZone ?? 'Local time'}
              </p>
            </div>
            <dl className={s.facts}>
              <div>
                <dt>Record</dt>
                <dd>{actionInWords(chosen.entity)}</dd>
              </div>
              {chosen.entityId ? (
                <div>
                  <dt>Record ID</dt>
                  <dd>{chosen.entityId}</dd>
                </div>
              ) : null}
              {chosen.actorUserId ? (
                <div>
                  <dt>Actor ID</dt>
                  <dd>{chosen.actorUserId}</dd>
                </div>
              ) : null}
              <div>
                <dt>Event ID</dt>
                <dd>{chosen.id}</dd>
              </div>
            </dl>
            <SheetHeading>Recorded details</SheetHeading>
            {details.length ? (
              <dl className={s.changes}>
                {details.map(({ name, text }) => (
                  <div key={name}>
                    <dt>{actionInWords(name)}</dt>
                    <dd>
                      {text.length > 280 ? (
                        <details>
                          <summary>
                            Show full value · {text.length.toLocaleString()} characters
                          </summary>
                          <pre>{text}</pre>
                        </details>
                      ) : (
                        text
                      )}
                    </dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p>No further details were recorded.</p>
            )}
          </div>
        </SidePanel>
      ) : null}
    </div>
  );
}
