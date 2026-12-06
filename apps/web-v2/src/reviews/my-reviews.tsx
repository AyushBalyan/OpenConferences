'use client';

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
  QueueChips,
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
import shell from '@/shell/shell.module.css';
import flow from '@/flow/flow.module.css';
import styles from './reviews.module.css';

export const STATE: Record<ReviewState, { label: string; tone: BadgeTone }> = {
  'not-started': { label: 'Not started', tone: 'neutral' },
  draft: { label: 'Draft saved', tone: 'action' },
  submitted: { label: 'Submitted', tone: 'good' },
  'changes-not-sent': { label: 'Changes not sent', tone: 'attention' },
  closed: { label: 'Closed', tone: 'neutral' },
};

type Queue = 'todo' | 'done';

export function reviewAddress(assignment: Pick<Assignment, 'id' | 'conferenceId'>): string {
  return `/c/${assignment.conferenceId}/my-reviews/${assignment.id}`;
}

/** My reviews: the papers a reviewer has been given, what is due first. */
export function MyReviews() {
  const conference = useConference();
  const timeZone = conference.timeZone ?? null;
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
  const rows = current === 'todo' ? todo : done;
  const open = all.find((item) => item.id === openId) ?? null;
  const now = new Date();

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
    <div className={shell.column}>
      <PageHeader
        title="My reviews"
        lead={`The papers you have been asked to review for ${conference.name}.`}
      />
      {notice ? <Message tone="good">{notice}</Message> : null}
      {loaded.state === 'failed' ? <Message tone="danger">{loaded.problem}</Message> : null}
      {loaded.state === 'ready' && all.length > 0 ? (
        <QueueChips
          label="Show"
          options={[
            { key: 'todo', label: 'To do', count: todo.length },
            { key: 'done', label: 'Sent or closed', count: done.length },
          ]}
          current={current}
          onChange={(next) => {
            setQueue(next);
            setOpenId(null);
          }}
        />
      ) : null}
      {loaded.state !== 'failed' ? (
        <div className={styles.split}>
          <div className={styles.list}>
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
        <p className={flow.text}>
          “{declining?.paperTitle}” leaves your list
          {declining && reviewState(declining) === 'draft' ? ', with the draft you saved' : ''}, and
          the people running reviews find another reviewer.
        </p>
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
