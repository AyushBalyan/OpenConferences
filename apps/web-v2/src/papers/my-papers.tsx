'use client';

import { LoadFailure } from '@/components/load-failure';
import { Glyph } from '@/components/glyph';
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
import { SummaryCards, ListSearch } from '@/running/work-list';
import work from '@/running/work-list.module.css';
import ui from '@/flow/participant.module.css';
import flow from '@/flow/flow.module.css';
import { STATUS } from './paper-page';
import styles from './papers.module.css';

/** Where a paper in the list leads: a draft back to the form, anything else to its page. */
export function paperAddress(paper: Pick<Paper, 'id' | 'conferenceId' | 'status'>): string {
  return paper.status === 'DRAFT'
    ? `/c/${paper.conferenceId}/submit?paper=${paper.id}`
    : `/c/${paper.conferenceId}/papers/${paper.id}`;
}

const groups = [
  { key: 'all', label: 'All papers', icon: 'My papers', detail: 'Every submission and draft' },
  { key: 'drafts', label: 'Drafts', icon: 'My reviews', detail: 'Started, not submitted' },
  { key: 'review', label: 'In review', icon: 'Reviews', detail: 'With the review team' },
  { key: 'decisions', label: 'Decided', icon: 'Decisions', detail: 'Includes final versions' },
] as const;
type Group = (typeof groups)[number]['key'];
function inGroup(paper: Paper, group: Group) {
  switch (group) {
    case 'all':
      return true;
    case 'drafts':
      return paper.status === 'DRAFT';
    case 'review':
      return paper.status === 'UNDER_REVIEW';
    case 'decisions':
      return paper.status === 'DECISION_MADE' || paper.status === 'CAMERA_READY';
  }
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

  const [group, setGroup] = useState<Group>('all');
  const [query, setQuery] = useState('');
  const all = papers.data ?? [];
  const rows = all.filter(
    (paper) =>
      inGroup(paper, group) &&
      [paper.title || 'Untitled draft', paper.submissionNumber, STATUS[paper.status].label]
        .join(' ')
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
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
            <div className={styles.reference}>
              {paper.submissionNumber}
              <Link href={paperAddress(paper) + '/submitted'}>Receipt</Link>
            </div>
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
      heading: 'Date',
      cell: (paper) =>
        paper.submittedAt
          ? 'Submitted ' + formatDay(paper.submittedAt, timeZone)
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
          <ButtonLink kind="quiet" href={paperAddress(paper) + '#follow-up'}>
            {paper.status === 'DECISION_MADE'
              ? 'Decision'
              : paper.status === 'CAMERA_READY'
                ? 'Final version'
                : paper.status === 'SUBMITTED'
                  ? 'Submission'
                  : paper.status === 'UNDER_REVIEW'
                    ? 'Next step'
                    : 'Details'}{' '}
            <Glyph name="Arrow" size={16} />
          </ButtonLink>
        ),
    },
  ];

  return (
    <div className={work.page}>
      <PageHeader title="My papers" lead={conference.name}>
        {submissionsOpen ? (
          <ButtonLink kind="main" href={`/c/${conference.id}/submit`}>
            <Glyph name="Submit a paper" size={16} /> Submit a paper
          </ButtonLink>
        ) : null}
      </PageHeader>
      {papers.state === 'failed' ? <LoadFailure {...papers} /> : null}
      {papers.state !== 'failed' ? (
        <>
          {all.length > 0 ? (
            <>
              <SummaryCards
                loading={false}
                cards={groups.map((item) => ({
                  ...item,
                  count: all.filter((paper) => inGroup(paper, item.key)).length,
                  active: group === item.key,
                  select: () => setGroup(item.key),
                }))}
              />
              <div className={ui.search}>
                <ListSearch
                  label="Search by title, number or status"
                  value={query}
                  onChange={setQuery}
                />
                <span>
                  {rows.length} of {all.length} papers
                </span>
              </div>
            </>
          ) : null}
          <div className={ui.table + ' ' + ui.author}>
            <DataList
              caption="My papers"
              columns={columns}
              rows={rows}
              rowKey={(paper) => paper.id}
              loading={papers.state === 'loading'}
              empty={
                all.length ? (
                  <EmptyState
                    illustration="noResults"
                    title="No matching papers"
                    text="Try another search or paper status."
                  >
                    <Button
                      kind="second"
                      onClick={() => {
                        setGroup('all');
                        setQuery('');
                      }}
                    >
                      Show all papers
                    </Button>
                  </EmptyState>
                ) : (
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
                )
              }
            />
          </div>
        </>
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
