'use client';

import { useState } from 'react';
import type { z } from 'zod';
import type { auditLogEntrySchema } from '@openconferences/schemas';
import { DataList, EmptyState, Message, SidePanel, type Column, SheetHeading } from '@/components';
import { api, expectStatus, PAGE_SIZE, problemText } from '@/lib/browser-api';
import { actionInWords, diffLines } from '@/lib/integrations';
import { useLoad } from '@/lib/use-load';
import { useConference } from '@/shell/conference-shell';
import flow from '@/flow/flow.module.css';
import work from '@/running/work-list.module.css';
import { RowAction } from '@/running/work-list';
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
  const [cursor, setCursor] = useState<string | null>(null);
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
  const loaded = useLoad(
    async () => {
      const [first, members] = await Promise.all([
        page(),
        // Names for the people who acted. The log is readable without them.
        api.conferences
          .listMembers({ params: { id }, query: { limit: PAGE_SIZE } })
          .then((answer) => (answer.status === 200 ? answer.body.data : []))
          .catch(() => []),
      ]);
      setMore([]);
      setCursor(first.nextCursor);
      return {
        entries: first.data,
        names: new Map(members.map((member) => [member.userId, member.name])),
      };
    },
    [id],
    { remember: 'settings-audit' },
  );

  const rows = [...(loaded.data?.entries ?? []), ...more];
  const who = (entry: Entry) =>
    entry.actorUserId
      ? (loaded.data?.names.get(entry.actorUserId) ?? 'Someone no longer in the conference')
      : 'The system';
  const chosen = rows.find((row) => row.id === openId) ?? null;

  const showMore = async () => {
    if (busy || !cursor) return;
    setBusy(true);
    try {
      const next = await page(cursor);
      setMore([...more, ...next.data]);
      setCursor(next.nextCursor);
    } catch (error) {
      setProblem(problemText(error, "We couldn't load more of the audit log."));
    }
    setBusy(false);
  };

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
      key: 'when',
      heading: 'When',
      cell: (row) => <span className={flow.small}>{when(row.createdAt, timeZone)}</span>,
    },
    { key: 'action', heading: '', cell: () => <RowAction label="Details" /> },
  ];

  return (
    <>
      <p className={flow.small}>
        Every change to the conference&apos;s set-up, roles, decisions and money is written here,
        newest first. Times are in {timeZone ?? 'your own time zone'}.
      </p>
      {loaded.state === 'failed' ? <Message tone="danger">{loaded.problem}</Message> : null}
      {problem ? <Message tone="danger">{problem}</Message> : null}
      <div className={styles.split}>
        <div className={work.list}>
          <DataList
            caption="Audit log"
            columns={columns}
            rows={rows}
            rowKey={(row) => row.id}
            selectedKey={openId}
            onSelect={(row) => setOpenId(row.id === openId ? null : row.id)}
            loading={loaded.state === 'loading'}
            hasMore={Boolean(cursor)}
            onReachEnd={() => void showMore()}
            empty={
              <EmptyState
                illustration="allDone"
                title="Nothing recorded yet"
                text="Changes appear here as they are made."
              />
            }
          />
        </div>
        {chosen ? (
          <SidePanel
            key={chosen.id}
            kicker={when(chosen.createdAt, timeZone)}
            title={actionInWords(chosen.action)}
            onClose={() => setOpenId(null)}
          >
            <div className={flow.stack}>
              <p className={flow.small}>
                By {who(chosen)}. It concerns: {actionInWords(chosen.entity).toLowerCase()}
                {chosen.entityId ? ` ${chosen.entityId}` : ''}.
              </p>
              {diffLines(chosen.diff).length > 0 ? (
                <>
                  <SheetHeading>What was recorded</SheetHeading>
                  <p className={styles.prose}>{diffLines(chosen.diff).join('\n')}</p>
                </>
              ) : (
                <p className={flow.small}>No further details were recorded.</p>
              )}
            </div>
          </SidePanel>
        ) : null}
      </div>
    </>
  );
}
