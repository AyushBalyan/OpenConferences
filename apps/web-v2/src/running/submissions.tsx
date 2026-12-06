'use client';

import { useEffect, useState } from 'react';
import {
  Badge,
  Button,
  ButtonLink,
  DataList,
  EmptyState,
  Message,
  PageHeader,
  QueueChips,
  SidePanel,
  TextField,
  type Column,
  SheetHeading,
} from '@/components';
import { api, expectStatus, PAGE_SIZE, problemText } from '@/lib/browser-api';
import type { Paper } from '@/lib/submission';
import { formatDay } from '@/lib/submit-link';
import { useLoad } from '@/lib/use-load';
import { STATUS } from '@/papers/paper-page';
import { useConference } from '@/shell/conference-shell';
import shell from '@/shell/shell.module.css';
import flow from '@/flow/flow.module.css';
import styles from './running.module.css';

type Queue = 'all' | 'waiting' | 'review' | 'decided' | 'withdrawn';

const QUEUES: Record<Queue, { label: string; has: (paper: Paper) => boolean }> = {
  all: { label: 'All', has: () => true },
  waiting: { label: 'Not in review yet', has: (paper) => paper.status === 'SUBMITTED' },
  review: { label: 'In review', has: (paper) => paper.status === 'UNDER_REVIEW' },
  decided: {
    label: 'Decided',
    has: (paper) => paper.status === 'DECISION_MADE' || paper.status === 'CAMERA_READY',
  },
  withdrawn: {
    label: 'Withdrawn',
    has: (paper) => paper.status === 'WITHDRAWN' || paper.status === 'WITHDRAWN_NONPAYMENT',
  },
};

/** Submissions: every paper sent to the conference, for the people who run reviews. */
export function Submissions() {
  const conference = useConference();
  const timeZone = conference.timeZone ?? null;
  const [queue, setQueue] = useState<Queue>('all');
  const [typed, setTyped] = useState('');
  const [search, setSearch] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  // What is typed is searched for a moment after the typing stops.
  useEffect(() => {
    const timer = setTimeout(() => setSearch(typed.trim()), 300);
    return () => clearTimeout(timer);
  }, [typed]);

  const loaded = useLoad(
    async () => {
      const all: Paper[] = [];
      let cursor: string | undefined;
      for (let page = 0; page < 50; page += 1) {
        const listed = expectStatus(
          await api.submission.listPapers({
            params: { conferenceId: conference.id },
            query: {
              mine: false,
              limit: PAGE_SIZE,
              ...(search ? { q: search } : {}),
              ...(cursor ? { cursor } : {}),
            },
          }),
          200,
          "We couldn't load the submissions.",
        );
        all.push(...listed.data);
        if (!listed.nextCursor) break;
        cursor = listed.nextCursor;
      }
      // Drafts belong to their authors until they are submitted.
      return all.filter((paper) => paper.status !== 'DRAFT');
    },
    [conference.id, search],
    { remember: 'submissions' },
  );

  const all = loaded.data ?? [];
  const rows = all.filter(QUEUES[queue].has);
  const open = all.find((paper) => paper.id === openId) ?? null;

  const openPdf = async (paper: Paper) => {
    const version = paper.currentVersion ?? paper.latestVersion;
    if (!version || opening) return;
    setOpening(true);
    setProblem(null);
    try {
      const link = expectStatus(
        await api.submission.downloadVersion({
          params: { conferenceId: conference.id, paperId: paper.id, versionId: version.id },
          query: { disposition: 'inline' },
        }),
        200,
        "We couldn't open the PDF.",
      );
      window.open(link.downloadUrl, '_blank', 'noopener');
    } catch (error) {
      setProblem(problemText(error, "We couldn't open the PDF."));
    }
    setOpening(false);
  };

  const authorsOf = (paper: Paper) =>
    [...(paper.authorships ?? [])].sort((a, b) => a.order - b.order);

  const columns: Column<Paper>[] = [
    {
      key: 'paper',
      heading: 'Paper',
      cell: (paper) => (
        <span className={styles.cell}>
          <span className={flow.strong}>{paper.title}</span>
          <span className={flow.small}>
            {paper.submissionNumber ?? 'No number'}
            {authorsOf(paper).length > 0
              ? ` · ${authorsOf(paper)
                  .map((author) => author.fullName)
                  .join(', ')}`
              : ''}
          </span>
        </span>
      ),
    },
    {
      key: 'status',
      heading: 'Status',
      cell: (paper) => <Badge tone={STATUS[paper.status].tone}>{STATUS[paper.status].label}</Badge>,
    },
    {
      key: 'when',
      heading: 'Submitted',
      cell: (paper) => formatDay(paper.submittedAt ?? null, timeZone) ?? '',
    },
  ];

  return (
    <div className={shell.column}>
      <PageHeader title="Submissions" lead={`Every paper sent to ${conference.name}.`} />
      <div className={styles.toolbar}>
        <QueueChips
          label="Show"
          options={(Object.keys(QUEUES) as Queue[]).map((key) => ({
            key,
            label: QUEUES[key].label,
            count: all.filter(QUEUES[key].has).length,
          }))}
          current={queue}
          onChange={(next) => {
            setQueue(next);
            setOpenId(null);
          }}
        />
        <div className={styles.search}>
          <TextField
            label="Search by title, number or author"
            type="search"
            maxLength={200}
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
          />
        </div>
      </div>
      {loaded.state === 'failed' ? <Message tone="danger">{loaded.problem}</Message> : null}
      {problem ? <Message tone="danger">{problem}</Message> : null}
      {loaded.state !== 'failed' ? (
        <div className={styles.split}>
          <div className={styles.list}>
            <DataList
              caption="Submissions"
              columns={columns}
              rows={rows}
              rowKey={(paper) => paper.id}
              selectedKey={openId}
              onSelect={(paper) => setOpenId(paper.id === openId ? null : paper.id)}
              loading={loaded.state === 'loading'}
              empty={
                search ? (
                  <EmptyState
                    illustration="noResults"
                    title="No papers match"
                    text="Try part of the title, the paper's number, or an author's name."
                  />
                ) : all.length === 0 ? (
                  <EmptyState
                    illustration="noPapers"
                    title="No submissions yet"
                    text="Papers appear here as authors submit them."
                  />
                ) : (
                  <EmptyState
                    illustration="noResults"
                    title="Nothing in this queue"
                    text="No paper is in this state right now."
                  />
                )
              }
            />
          </div>
          {open ? (
            <SidePanel
              kicker={open.submissionNumber ?? undefined}
              title={open.title}
              onClose={() => setOpenId(null)}
            >
              <div className={flow.stack}>
                <div className={flow.row}>
                  <Badge tone={STATUS[open.status].tone}>{STATUS[open.status].label}</Badge>
                  <span className={flow.small}>
                    Submitted {formatDay(open.submittedAt ?? null, timeZone)}
                  </span>
                </div>
                <div>
                  <SheetHeading>Authors</SheetHeading>
                  <ul className={flow.list}>
                    {authorsOf(open).map((author) => (
                      <li key={author.id}>
                        {author.fullName}
                        {author.affiliation ? `, ${author.affiliation}` : ''}
                        {author.isCorresponding ? ' (corresponding)' : ''}
                      </li>
                    ))}
                  </ul>
                </div>
                <SheetHeading>Abstract</SheetHeading>
                <p className={styles.prose}>{open.abstract}</p>
                {open.keywords.length > 0 ? (
                  <p className={flow.small}>Keywords: {open.keywords.join(', ')}</p>
                ) : null}
                <ButtonLink kind="main" href={`/c/${conference.id}/papers/${open.id}`}>
                  Open the paper page
                </ButtonLink>
                <div className={flow.row}>
                  <Button
                    kind="second"
                    busy={opening}
                    disabled={!(open.currentVersion ?? open.latestVersion)}
                    onClick={() => void openPdf(open)}
                  >
                    Open the PDF
                  </Button>
                </div>
              </div>
            </SidePanel>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
