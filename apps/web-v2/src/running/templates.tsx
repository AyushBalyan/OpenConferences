'use client';

import { LoadFailure } from '@/components/load-failure';
import { useState } from 'react';
import { Badge, DataList, QueueChips, type Column } from '@/components';
import { api, expectStatus, PAGE_SIZE } from '@/lib/browser-api';
import { emailName, inUse, wordings, type EmailWording, type Template } from '@/lib/templates';
import { useLoad } from '@/lib/use-load';
import flow from '@/flow/flow.module.css';
import styles from './running.module.css';
import work from './work-list.module.css';
import c from './communications.module.css';
import { ListSearch, RowAction } from './work-list';
import { TemplateMaker } from './template-maker';

type Whose = 'all' | 'own' | 'standard';

/**
 * Email templates: every email the product sends, and whose wording each one
 * uses. Choosing one opens the template maker for it.
 */
export function Templates({
  conferenceId,
  openKey,
  onOpen,
}: {
  conferenceId: string;
  openKey: string | null;
  onOpen: (key: string | null) => void;
}) {
  const [whose, setWhose] = useState<Whose>('all');
  const [typed, setTyped] = useState('');

  const loaded = useLoad(
    async () => {
      const rows: Template[] = [];
      let cursor: string | undefined;
      do {
        const page = expectStatus(
          await api.messaging.listNotificationTemplates({
            params: { id: conferenceId },
            query: { limit: PAGE_SIZE, ...(cursor ? { cursor } : {}) },
          }),
          200,
          "We couldn't load the email templates.",
        );
        rows.push(...page.data);
        cursor = page.nextCursor ?? undefined;
      } while (cursor);
      return wordings(rows);
    },
    [conferenceId],
    { remember: 'templates' },
  );
  const all = loaded.data ?? [];

  if (openKey) {
    return (
      <TemplateMaker
        key={openKey}
        conferenceId={conferenceId}
        emailKey={openKey}
        ownId={all.find((item) => item.key === openKey)?.own?.id ?? null}
        onBack={() => onOpen(null)}
        onChanged={loaded.reload}
      />
    );
  }

  const wanted = typed.trim().toLowerCase();
  const shown = all.filter(
    (row) =>
      (whose === 'all' || (whose === 'own') === Boolean(row.own)) &&
      (!wanted ||
        emailName(row.key).toLowerCase().includes(wanted) ||
        (inUse(row)?.subject ?? '').toLowerCase().includes(wanted)),
  );

  const columns: Column<EmailWording>[] = [
    {
      key: 'email',
      heading: 'Email',
      cell: (row) => (
        <span className={styles.cell}>
          <span className={flow.strong}>{emailName(row.key)}</span>
          <span className={flow.small}>{inUse(row)?.subject ?? 'No wording'}</span>
        </span>
      ),
    },
    {
      key: 'whose',
      heading: 'Wording',
      cell: (row) => (row.own ? <Badge tone="action">Your own</Badge> : <Badge>Standard</Badge>),
    },
    { key: 'action', heading: '', cell: () => <RowAction label="Edit" /> },
  ];

  return (
    <>
      <p className={flow.small}>
        Every email the product sends. Open one to reword it in plain text and see how it will read.
        Your own wording applies to every conference of your organisation.
      </p>
      <div className={work.filters}>
        <QueueChips
          label="Show emails"
          options={[
            { key: 'all' as const, label: 'All', count: all.length },
            {
              key: 'own' as const,
              label: 'Your own wording',
              count: all.filter((row) => row.own).length,
            },
            {
              key: 'standard' as const,
              label: 'Standard wording',
              count: all.filter((row) => !row.own).length,
            },
          ]}
          current={whose}
          onChange={setWhose}
        />
      </div>
      <div className={work.controls + ' ' + c.tools}>
        <ListSearch label="Search by email or subject" value={typed} onChange={setTyped} />
      </div>
      <div className={work.list + ' ' + c.list}>
        <DataList
          failure={loaded.state === 'failed' ? <LoadFailure {...loaded} /> : null}
          caption="Email templates"
          columns={columns}
          rows={shown}
          rowKey={(row) => row.key}
          onSelect={(row) => onOpen(row.key)}
          loading={loaded.state === 'loading'}
        />
      </div>
    </>
  );
}
