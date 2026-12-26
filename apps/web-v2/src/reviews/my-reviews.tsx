'use client';
import { LoadFailure } from '@/components/load-failure';
import { Recovery } from '@/components/recovery';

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
  SheetHeading,
  SidePanel,
  TextArea,
  type BadgeTone,
  type Column,
} from '@/components';
import { api, expectStatus, PAGE_SIZE, problemText } from '@/lib/browser-api';
import {
  dueIn,
  inOrder,
  isToDo,
  reviewState,
  type Assignment,
  type ReviewState,
} from '@/lib/reviewing';
import { formatDay } from '@/lib/submit-link';
import { useLoad } from '@/lib/use-load';
import { useConference } from '@/shell/conference-shell';
import { SummaryCards, ListSearch } from '@/running/work-list';
import work from '@/running/work-list.module.css';
import ui from '@/flow/participant.module.css';
import flow from '@/flow/flow.module.css';
import styles from './reviews.module.css';

export const STATE: Record<ReviewState, { label: string; tone: BadgeTone }> = {
  'not-started': { label: 'Not started', tone: 'neutral' },
  draft: { label: 'Draft saved', tone: 'action' },
  submitted: { label: 'Submitted', tone: 'good' },
  'changes-not-sent': { label: 'Changes not sent', tone: 'attention' },
  closed: { label: 'Closed', tone: 'neutral' },
};

type Queue = 'todo' | 'drafts' | 'late' | 'done';

export function reviewAddress(assignment: Pick<Assignment, 'id' | 'conferenceId'>): string {
  return `/c/${assignment.conferenceId}/my-reviews/${assignment.id}`;
}

/** My reviews: the papers a reviewer has been given, what is due first. */
export function MyReviews() {
  const conference = useConference();
  const timeZone = conference.timeZone ?? null;
  const [query, setQuery] = useState('');
  const [queue, setQueue] = useState<Queue | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [declining, setDeclining] = useState<Assignment | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loaded = useLoad(
    async () => {
      const all: Assignment[] = [];
      let cursor: string | undefined;
      for (let page = 0; page < 20; page += 1) {
        const listed = expectStatus(
          await api.review.listMyAssignments({
            params: { conferenceId: conference.id },
            query: { limit: PAGE_SIZE, ...(cursor ? { cursor } : {}) },
          }),
          200,
          "We couldn't load your reviews.",
        );
        all.push(...listed.data);
        if (!listed.nextCursor) break;
        cursor = listed.nextCursor;
      }
      return inOrder(all);
    },
    [conference.id],
    { remember: 'my-reviews' },
  );

  const all = loaded.data ?? [];
  const todo = all.filter(isToDo);
  const done = all.filter((item) => !isToDo(item));
  // Start on what is still to do; if nothing is, show what was sent.
  const current: Queue = queue ?? (todo.length > 0 || done.length === 0 ? 'todo' : 'done');

  const open = all.find((item) => item.id === openId) ?? null;
  const now = new Date();
  const queues = {
    todo: { items: todo, label: 'To do', detail: 'Earliest deadline first', icon: 'Reviews' },
    drafts: {
      items: all.filter((item) => ['draft', 'changes-not-sent'].includes(reviewState(item))),
      label: 'Drafts',
      detail: 'Includes unsent changes',
      icon: 'My reviews',
    },
    late: {
      items: todo.filter((item) => dueIn(item.dueAt, now)?.tone === 'late'),
      label: 'Overdue',
      detail: 'Past the review deadline',
      icon: 'Clock',
    },
    done: { items: done, label: 'Sent or closed', detail: 'Previous reviews', icon: 'Decisions' },
  };
  const rows = queues[current].items.filter((item) =>
    [item.paperTitle, item.submissionNumber, ...(item.paperKeywords ?? [])]
      .join(' ')
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );

  const decline = async () => {
    if (!declining || busy || !reason.trim()) return;
    setProblem(null);
    setBusy(true);
    try {
      expectStatus(
        await api.review.declineAssignment({
          params: { conferenceId: conference.id, assignmentId: declining.id },
          body: { reason: reason.trim() },
        }),
        200,
        "We couldn't decline the paper. Try again.",
      );
      setNotice(`You declined “${declining.paperTitle}”. The people running reviews can see why.`);
      setDeclining(null);
      setOpenId(null);
      setReason('');
      loaded.reload();
    } catch (error) {
      setProblem(problemText(error, "We couldn't decline the paper. Try again."));
    }
    setBusy(false);
  };

  const columns: Column<Assignment>[] = [
    {
      key: 'paper',
      heading: 'Paper',
      cell: (item) => (
        <span className={styles.paper}>
          <span className={flow.strong}>{item.paperTitle}</span>
          <span className={flow.small}>
            {item.submissionNumber ?? 'No number'}
            {item.roundNumber > 1 ? ` · Review cycle ${item.roundNumber}` : ''}
          </span>
        </span>
      ),
    },
    {
      key: 'due',
      heading: 'Due',
      cell: (item) => {
        const due = isToDo(item) ? dueIn(item.dueAt, now) : null;
        return (
          <span className={styles.due}>
            <span>{formatDay(item.dueAt, timeZone) ?? 'No date'}</span>
            {due && due.tone !== 'neutral' ? <Badge tone={due.tone}>{due.label}</Badge> : null}
          </span>
        );
      },
    },
    {
      key: 'state',
      heading: 'Your review',
      cell: (item) => {
        const state = STATE[reviewState(item)];
        return <Badge tone={state.tone}>{state.label}</Badge>;
      },
    },
    {
      key: 'action',
      heading: '',
      cell: (item) => {
        const state = reviewState(item);
        return (
          <ButtonLink kind={isToDo(item) ? 'second' : 'quiet'} href={reviewAddress(item)}>
            {state === 'not-started'
              ? 'Start review'
              : state === 'draft'
                ? 'Continue'
                : state === 'changes-not-sent'
                  ? 'Finish changes'
                  : 'Open'}
          </ButtonLink>
        );
      },
    },
  ];

  const openDue = open && isToDo(open) ? dueIn(open.dueAt, now) : null;

  return (
    <div className={work.page}>
      <PageHeader title="My reviews" lead={conference.name} />
      {notice ? <Message tone="good">{notice}</Message> : null}
      {loaded.state === 'failed' ? <LoadFailure {...loaded} /> : null}
      {loaded.state === 'ready' && all.length > 0 ? (
        <>
          <SummaryCards
            loading={false}
            cards={(Object.keys(queues) as Queue[]).map((key) => ({
              label: queues[key].label,
              detail: queues[key].detail,
              icon: queues[key].icon,
              count: queues[key].items.length,
              active: current === key,
              select: () => {
                setQueue(key);
                setOpenId(null);
              },
            }))}
          />
          <div className={ui.search}>
            <ListSearch
              label="Search by title, number or keyword"
              value={query}
              onChange={setQuery}
            />
            <span>
              {rows.length} of {queues[current].items.length} assignments
            </span>
          </div>
        </>
      ) : null}
      {loaded.state !== 'failed' ? (
        <div className={ui.split}>
          <div className={ui.table}>
            <DataList
              caption="My reviews"
              columns={columns}
              rows={rows}
              rowKey={(item) => item.id}
              selectedKey={openId}
              onSelect={(item) => setOpenId(item.id === openId ? null : item.id)}
              loading={loaded.state === 'loading'}
              empty={
                all.length === 0 ? (
                  <EmptyState
                    illustration="noReviews"
                    title="No papers to review yet"
                    text="When a paper is assigned to you, it appears here with its date, and we email you."
                  />
                ) : query.trim() || current === 'drafts' || current === 'late' ? (
                  <EmptyState
                    illustration="noResults"
                    title={
                      query.trim()
                        ? 'No matching assignments'
                        : current === 'late'
                          ? 'No overdue reviews'
                          : 'No saved drafts'
                    }
                    text="Choose another view or search."
                  />
                ) : current === 'todo' ? (
                  <EmptyState
                    illustration="allDone"
                    title="Nothing left to review"
                    text="You have sent every review you were asked for. Thank you."
                  />
                ) : (
                  <EmptyState
                    illustration="noReviews"
                    title="Nothing sent yet"
                    text="Reviews you have sent appear here."
                  />
                )
              }
            />
          </div>
          {open ? (
            <SidePanel
              kicker={open.submissionNumber ?? undefined}
              title={open.paperTitle}
              onClose={() => setOpenId(null)}
            >
              <div className={flow.stack}>
                <div className={flow.row}>
                  <Badge tone={STATE[reviewState(open)].tone}>
                    {STATE[reviewState(open)].label}
                  </Badge>
                  {openDue ? (
                    <Badge tone={openDue.tone}>{openDue.label}</Badge>
                  ) : (
                    <span className={flow.small}>Due {formatDay(open.dueAt, timeZone)}</span>
                  )}
                </div>
                {open.paperAbstract ? (
                  <>
                    <SheetHeading>What the paper is about</SheetHeading>
                    <p className={styles.prose}>{open.paperAbstract}</p>
                  </>
                ) : null}
                {open.paperKeywords && open.paperKeywords.length > 0 ? (
                  <p className={flow.small}>Keywords: {open.paperKeywords.join(', ')}</p>
                ) : null}
                <SheetHeading>Your review</SheetHeading>
                <ButtonLink kind="main" href={reviewAddress(open)}>
                  {reviewState(open) === 'not-started' ? 'Start review' : 'Open the review'}
                </ButtonLink>
                {isToDo(open) ? (
                  <div>
                    <SheetHeading>Cannot review it?</SheetHeading>
                    <p className={flow.small}>
                      A conflict of interest, a paper outside your field, or no time are all good
                      reasons to say so early.
                    </p>
                    <Button
                      kind="quiet"
                      onClick={() => {
                        setProblem(null);
                        setReason('');
                        setDeclining(open);
                      }}
                    >
                      Decline this paper
                    </Button>
                  </div>
                ) : null}
              </div>
            </SidePanel>
          ) : null}
        </div>
      ) : null}
      <Modal
        open={declining !== null}
        warning
        kicker="This cannot be undone"
        title="Decline this paper?"
        onClose={() => setDeclining(null)}
        actions={
          <>
            <Button kind="second" onClick={() => setDeclining(null)}>
              Keep the paper
            </Button>
            <Button
              kind="danger"
              busy={busy}
              disabled={!reason.trim()}
              onClick={() => void decline()}
            >
              Decline the paper
            </Button>
          </>
        }
      >
        <Recovery title={declining?.paperTitle ?? 'This paper'} tone="attention" icon="Reviews">
          {declining && reviewState(declining) === 'draft'
            ? 'You’ll lose access to your saved draft. '
            : null}
          The paper will leave your list so the organisers can assign another reviewer.
        </Recovery>
        <TextArea
          label="Why can you not review it?"
          hint="The people running reviews see this. The authors do not."
          rows={3}
          maxLength={1000}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
        />
        {problem ? <Message tone="danger">{problem}</Message> : null}
      </Modal>
    </div>
  );
}
