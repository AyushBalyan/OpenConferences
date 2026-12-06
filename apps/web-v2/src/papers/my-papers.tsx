'use client';

import Link from 'next/link';
import { useState } from 'react';
import {
  Badge,
  Button,
  ButtonLink,
  DataList,
  EmptyState,
  Message,
  Modal,
  PageHeader,
  type Column,
} from '@/components';
import { api, expectStatus, PAGE_SIZE, problemText } from '@/lib/browser-api';
import type { Paper } from '@/lib/submission';
import { formatDay } from '@/lib/submit-link';
import { useLoad } from '@/lib/use-load';
import { useConference } from '@/shell/conference-shell';
import shell from '@/shell/shell.module.css';
import flow from '@/flow/flow.module.css';
import { STATUS } from './paper-page';
import styles from './papers.module.css';

/** Where a paper in the list leads: a draft back to the form, anything else to its page. */
export function paperAddress(paper: Pick<Paper, 'id' | 'conferenceId' | 'status'>): string {
  return paper.status === 'DRAFT'
    ? `/c/${paper.conferenceId}/submit?paper=${paper.id}`
    : `/c/${paper.conferenceId}/papers/${paper.id}`;
}

/** My papers: everything the person has submitted or started in this conference. */
export function MyPapers() {
  const conference = useConference();
  const timeZone = conference.timeZone ?? null;
  const submissionsOpen = conference.status === 'CFP_OPEN';
  const [removing, setRemoving] = useState<Paper | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const papers = useLoad(
    async () => {
      const all: Paper[] = [];
      let cursor: string | undefined;
      for (let page = 0; page < 20; page += 1) {
        const listed = expectStatus(
          await api.submission.listPapers({
            params: { conferenceId: conference.id },
            query: { mine: true, limit: PAGE_SIZE, ...(cursor ? { cursor } : {}) },
          }),
          200,
          "We couldn't load your papers.",
        );
        all.push(...listed.data);
        if (!listed.nextCursor) break;
        cursor = listed.nextCursor;
      }
      return all;
    },
    [conference.id],
    { remember: 'my-papers' },
  );

  const remove = async () => {
    if (!removing || busy) return;
    setProblem(null);
    setBusy(true);
    try {
      expectStatus(
        await api.submission.deletePaper({
          params: { conferenceId: conference.id, paperId: removing.id },
        }),
        204,
        "We couldn't delete the draft.",
      );
      setRemoving(null);
      papers.reload();
    } catch (error) {
      setProblem(problemText(error, "We couldn't delete the draft. Try again."));
    }
    setBusy(false);
  };

  const columns: Column<Paper>[] = [
    {
      key: 'paper',
      heading: 'Paper',
      cell: (paper) => (
        <div>
          <Link href={paperAddress(paper)} className={styles.listTitle}>
            {paper.title || 'Untitled draft'}
          </Link>
          {paper.submissionNumber ? (
            <div className={flow.small}>{paper.submissionNumber}</div>
          ) : null}
        </div>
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
      cell: (paper) =>
        paper.submittedAt
          ? formatDay(paper.submittedAt, timeZone)
          : `Started ${formatDay(paper.createdAt, timeZone)}`,
    },
    {
      key: 'action',
      heading: '',
      cell: (paper) =>
        paper.status === 'DRAFT' ? (
          <div className={flow.row}>
            {submissionsOpen ? (
              <ButtonLink kind="second" href={paperAddress(paper)}>
                Continue
              </ButtonLink>
            ) : null}
            <Button kind="quiet" onClick={() => setRemoving(paper)}>
              Delete draft
            </Button>
          </div>
        ) : (
          <ButtonLink kind="quiet" href={paperAddress(paper)}>
            Open
          </ButtonLink>
        ),
    },
  ];

  return (
    <div className={shell.column}>
      <PageHeader title="My papers" lead={`What you have submitted to ${conference.name}.`}>
        {submissionsOpen ? (
          <ButtonLink kind="main" href={`/c/${conference.id}/submit`}>
            Submit a paper
          </ButtonLink>
        ) : null}
      </PageHeader>
      {papers.state === 'failed' ? <Message tone="danger">{papers.problem}</Message> : null}
      {papers.state !== 'failed' ? (
        <DataList
          caption="My papers"
          columns={columns}
          rows={papers.data ?? []}
          rowKey={(paper) => paper.id}
          loading={papers.state === 'loading'}
          empty={
            <EmptyState
              illustration="noPapers"
              title="No papers yet"
              text={
                submissionsOpen
                  ? 'Papers you submit to this conference appear here, with where each one is.'
                  : 'Submissions to this conference are not open, so there is nothing to submit now.'
              }
            >
              {submissionsOpen ? (
                <ButtonLink kind="main" href={`/c/${conference.id}/submit`}>
                  Submit a paper
                </ButtonLink>
              ) : null}
            </EmptyState>
          }
        />
      ) : null}
      <Modal
        open={removing !== null}
        warning
        kicker="This cannot be undone"
        title="Delete this draft?"
        onClose={() => setRemoving(null)}
        actions={
          <>
            <Button kind="second" onClick={() => setRemoving(null)}>
              Keep the draft
            </Button>
            <Button kind="danger" busy={busy} onClick={() => void remove()}>
              Delete the draft
            </Button>
          </>
        }
      >
        <p className={flow.text}>
          “{removing?.title || 'Untitled draft'}” and its PDF are removed. It was never submitted,
          so nobody else is told.
        </p>
        {problem ? <Message tone="danger">{problem}</Message> : null}
      </Modal>
    </div>
  );
}
