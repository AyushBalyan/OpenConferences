'use client';

import { LoadFailure } from '@/components/load-failure';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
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
  SelectField,
  OptionCards,
  SidePanel,
  TextArea,
  ViewSwitch,
  type BadgeTone,
  type Column,
} from '@/components';
import { api, ApiProblem, expectStatus, PAGE_SIZE, problemText } from '@/lib/browser-api';
import {
  EMAIL_STATES,
  OUTCOMES,
  PENDING_QUEUES,
  canSend,
  emailState,
  hasDraft,
  inPendingQueue,
  isCurrent,
  isReady,
  latestLog,
  outcomeLabel,
  outcomeTone,
  pendingPapers,
  pruneDrafts,
  readDrafts,
  type Decision,
  type DecisionDraft,
  type Drafts,
  type EmailLog,
  type EmailState,
  type Outcome,
  type PendingQueue,
  type Progress,
} from '@/lib/decisions';
import { formatDay } from '@/lib/submit-link';
import { useLoad } from '@/lib/use-load';
import { useConference } from '@/shell/conference-shell';
import { useMe } from '@/shell/session';
import { SummaryCards, ListSearch, RowAction } from './work-list';
import work from './work-list.module.css';

import x from './exceptions.module.css';
import flow from '@/flow/flow.module.css';
import { Evidence, type ShareState } from './evidence';
import styles from './running.module.css';

type View = 'pending' | 'recorded';
type Note = { tone: 'good' | 'danger' | 'attention'; text: string } | null;

type DeliveryFilter = EmailState | 'PROBLEMS' | '';
function matchesDelivery(state: EmailState, filter: DeliveryFilter) {
  if (filter === 'PROBLEMS') return state === 'FAILED' || state === 'BOUNCED';
  return !filter || filter === state;
}

const EMAIL_TONE: Record<EmailState, BadgeTone> = {
  NOT_SENT: 'attention',
  QUEUED: 'action',
  SENT: 'good',
  FAILED: 'late',
  BOUNCED: 'late',
  UNCONFIRMED: 'neutral',
  UNKNOWN: 'neutral',
};
const EMPTY: DecisionDraft = { outcome: null, message: '', cycleId: null };

async function everyDecision(conferenceId: string): Promise<Decision[]> {
  const decisions: Decision[] = [];
  let cursor: string | undefined;
  do {
    const page = expectStatus(
      await api.review.listDecisions({
        params: { conferenceId },
        query: { limit: PAGE_SIZE, ...(cursor ? { cursor } : {}) },
      }),
      200,
      "We couldn't load the decisions.",
    );
    decisions.push(...page.data);
    cursor = page.nextCursor ?? undefined;
  } while (cursor);
  return decisions;
}

/** Every email about a decision. Null when the log could not be read. */
async function decisionEmails(conferenceId: string): Promise<EmailLog[] | null> {
  try {
    const logs: EmailLog[] = [];
    for (const templateKey of ['decision.notified', 'decision.accepted']) {
      let cursor: string | undefined;
      do {
        const page = expectStatus(
          await api.messaging.listNotificationLogs({
            params: { id: conferenceId },
            query: { templateKey, limit: 100, ...(cursor ? { cursor } : {}) },
          }),
          200,
          "We couldn't load the email log.",
        );
        logs.push(...page.data);
        cursor = page.nextCursor ?? undefined;
      } while (cursor);
    }
    return logs;
  } catch {
    return null;
  }
}

function matches(wanted: string, title: string, number: string | null | undefined): boolean {
  return (
    !wanted || title.toLowerCase().includes(wanted) || (number ?? '').toLowerCase().includes(wanted)
  );
}

function reviewsIn(row: Progress, minimum: number): string {
  return `${row.submittedReviewCount} of the ${minimum} ${minimum === 1 ? 'review' : 'reviews'} it needs`;
}

/**
 * Decisions: record an outcome for each paper, then send it to the authors
 * when ready. Recording never sends anything; sending is its own step.
 */
export function Decisions() {
  const conference = useConference();
  const me = useMe();
  const router = useRouter();
  const params = useSearchParams();
  const timeZone = conference.timeZone ?? null;
  const conferenceId = conference.id;
  const base = `/c/${conferenceId}/decisions`;
  const revisions = conference.modules.revisions === true;
  const outcomes = OUTCOMES.filter(
    (option) => revisions || (option.key !== 'MINOR_REVISION' && option.key !== 'MAJOR_REVISION'),
  );

  const view: View = params.get('view') === 'recorded' ? 'recorded' : 'pending';
  const queueParam = params.get('queue') ?? 'ALL';
  const queue = (queueParam in PENDING_QUEUES ? queueParam : 'ALL') as PendingQueue;
  const openPaper = params.get('paper');
  const openDecision = params.get('decision');

  const [typed, setTyped] = useState('');
  const [note, setNote] = useState<Note>(null);
  const [drafts, setDrafts] = useState<Drafts>({});
  const [restored, setRestored] = useState(false);
  const [unsaved, setUnsaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<'one' | 'all' | 'send' | 'sendAll' | null>(null);
  const [recipient, setRecipient] = useState<string | null>(null);
  const [outcomeFilter, setOutcomeFilter] = useState<Outcome | ''>('');
  const [emailFilter, setEmailFilter] = useState<DeliveryFilter>('');
  const [editing, setEditing] = useState<string | null>(null);
  const [accepted, setAccepted] = useState<Record<string, string>>({});
  const [targetIds, setTargetIds] = useState<string[]>([]);
  const [receipt, setReceipt] = useState<{
    sent: number;
    errors: { id: string; text: string }[];
  } | null>(null);
  const [progressText, setProgressText] = useState<string | null>(null);

  const loaded = useLoad(
    async () => {
      const [progress, decisions, coordination, logs, members] = await Promise.all([
        api.review.listReviewProgress({ params: { conferenceId } }),
        everyDecision(conferenceId),
        api.review
          .getCoordination({ params: { conferenceId }, query: {} })
          .then((answer) => (answer.status === 200 ? answer.body.data : null))
          .catch(() => null),
        decisionEmails(conferenceId),
        api.conferences
          .listMembers({ params: { id: conferenceId }, query: { limit: PAGE_SIZE } })
          .then((answer) => (answer.status === 200 ? answer.body.data : []))
          .catch(() => []),
      ]);
      const body = expectStatus(progress, 200, "We couldn't load the papers.");
      return {
        progress: body.data,
        minimum: body.minimumReviews,
        decisions,
        coordination,
        logs,
        members,
      };
    },
    [conferenceId],
    { remember: 'decisions' },
  );

  // Drafts live in this browser tab until they are recorded.
  const storageKey = `oc:decision-drafts:${me.id}:${conferenceId}`;
  useEffect(() => {
    try {
      setDrafts(readDrafts(window.sessionStorage.getItem(storageKey)));
    } catch {
      setUnsaved(true);
    }
    setRestored(true);
  }, [storageKey]);
  const keep = (next: Drafts) => {
    setDrafts(next);
    try {
      window.sessionStorage.setItem(storageKey, JSON.stringify(next));
      setUnsaved(false);
    } catch {
      setUnsaved(true);
    }
  };

  const progress = loaded.data?.progress ?? [];
  const decisions = loaded.data?.decisions ?? [];
  const minimum = loaded.data?.minimum ?? 1;
  const logs = loaded.data?.logs ?? null;
  const pending = pendingPapers(progress, decisions);

  // A draft for a paper that is decided, or that has moved to a new cycle, is dropped.
  const pendingKey = pending.map((row) => `${row.paperId}:${row.cycleId}`).join();
  const ready = loaded.state === 'ready' && restored;
  // The check always sees the latest drafts, and runs only when the waiting papers change.
  const prune = useRef(() => {});
  prune.current = () => {
    const kept = pruneDrafts(drafts, pending);
    if (
      Object.keys(kept).length !== Object.keys(drafts).filter((id) => hasDraft(drafts[id])).length
    )
      keep(kept);
  };
  useEffect(() => {
    if (ready) prune.current();
  }, [ready, pendingKey]);

  // A draft that could not be kept is lost on leaving; say so first.
  const atRisk = unsaved && Object.values(drafts).some(hasDraft);
  useEffect(() => {
    if (!atRisk) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [atRisk]);

  // Keep a successful request out of retries while its new log entry arrives.
  const rows = decisions.map((decision) => {
    const current = isCurrent(decision, progress);
    const observed = emailState(decision, logs);
    const previous =
      accepted[decision.id] === undefined ? null : (latestLog(decision, logs ?? [])?.id ?? '');
    const state: EmailState =
      accepted[decision.id] === previous && canSend(observed, current) ? 'QUEUED' : observed;
    return { decision, current, state, sendable: canSend(state, current) };
  });
  type Row = (typeof rows)[number];
  const queued = rows.some((row) => row.state === 'QUEUED');
  const reload = useRef(loaded.reload);
  reload.current = loaded.reload;
  useEffect(() => {
    if (!queued || view !== 'recorded') return;
    const timer = setInterval(() => reload.current(), 15_000);
    return () => clearInterval(timer);
  }, [queued, view]);

  const go = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params.toString());
    for (const [key, value] of Object.entries(changes)) {
      if (value === null) next.delete(key);
      else next.set(key, value);
    }
    const query = next.toString();
    router.replace(query ? `${base}?${query}` : base, { scroll: false });
  };

  if (loaded.state === 'failed') return <LoadFailure {...loaded} />;

  const wanted = typed.trim().toLowerCase();
  const shareFor = (paperId: string, cycleId: string | null): ShareState | null => {
    const rows = loaded.data?.coordination;
    if (!rows) return null;
    const row = rows.find((item) => item.paperId === paperId && item.cycleId === cycleId);
    return row ? { cycleVersion: row.cycleVersion, canShare: row.canReleaseReviews } : null;
  };
  /** True when the authors cannot yet read every review of the paper's current cycle. */
  const unshared = (paperId: string, cycleId: string | null): boolean => {
    const rows = loaded.data?.coordination;
    const row = rows?.find((item) => item.paperId === paperId && item.cycleId === cycleId);
    return !row || row.canReleaseReviews;
  };
  const done = (result: Note) => {
    setNote(result);
    loaded.reload();
  };

  // ---- Pending ----
  const shownPending = pending.filter(
    (row) =>
      inPendingQueue(queue, row, minimum, drafts) &&
      matches(wanted, row.paperTitle, row.submissionNumber),
  );
  const paper = pending.find((row) => row.paperId === openPaper) ?? null;
  const draft = paper ? (drafts[paper.paperId] ?? EMPTY) : EMPTY;
  const drafted = pending.filter((row) => drafts[row.paperId]?.outcome);
  const batch = drafted.slice(0, 100);
  const write = (row: Progress, change: Partial<DecisionDraft>) =>
    keep({
      ...drafts,
      [row.paperId]: { ...(drafts[row.paperId] ?? EMPTY), ...change, cycleId: row.cycleId },
    });
  const forget = (paperIds: string[]) => {
    const next = { ...drafts };
    for (const id of paperIds) delete next[id];
    keep(next);
  };

  const record = async () => {
    if (busy || !paper || !draft.outcome) return;
    setProblem(null);
    setBusy(true);
    const send = async () => {
      // The paper's own version is asked for just before, so an edit elsewhere is not overwritten.
      const fresh = expectStatus(
        await api.submission.getPaper({ params: { conferenceId, paperId: paper.paperId } }),
        200,
        "We couldn't load the paper.",
      );
      return expectStatus(
        await api.review.makeDecision({
          params: { conferenceId, paperId: paper.paperId },
          body: {
            ...(paper.cycleId ? { roundId: paper.cycleId } : {}),
            outcome: draft.outcome!,
            rationale: draft.message.trim() || null,
            version: fresh.version,
            notify: false,
          },
        }),
        201,
        "We couldn't record the decision. Your draft is kept; try again.",
      );
    };
    try {
      let answer;
      try {
        answer = await send();
      } catch (error) {
        if (!(
          error instanceof ApiProblem &&
          error.status === 409 &&
          /modified/.test(error.message)
        ))
          throw error;
        answer = await send();
      }
      const label = paper.submissionNumber ?? `“${paper.paperTitle}”`;
      forget([paper.paperId]);
      setConfirming(null);
      // On to the next paper in the list, if there is one.
      const index = shownPending.findIndex((row) => row.paperId === paper.paperId);
      const next = shownPending[index + 1] ?? shownPending[index - 1] ?? null;
      go({ paper: next ? next.paperId : null });
      done({
        tone: 'good',
        text: `${outcomeLabel(draft.outcome)} recorded for ${label}. No email has been sent; send it from Recorded.${answer.warnings.length > 0 ? ` ${answer.warnings.join(' ')}` : ''}`,
      });
    } catch (error) {
      setProblem(
        problemText(error, "We couldn't record the decision. Your draft is kept; try again."),
      );
    }
    setBusy(false);
  };

  const recordAll = async () => {
    if (busy || drafted.length === 0) return;
    setProblem(null);
    setBusy(true);
    try {
      const answer = expectStatus(
        await api.review.bulkDecideCurrent({
          params: { conferenceId },
          body: {
            items: batch.map((row) => ({
              paperId: row.paperId,
              outcome: drafts[row.paperId]!.outcome!,
              rationale: drafts[row.paperId]!.message.trim() || null,
            })),
            notify: false,
          },
        }),
        201,
        "We couldn't record the decisions. Your drafts are kept; try again.",
      );
      forget(answer.data.map((decision) => decision.paperId));
      setConfirming(null);
      const failures = answer.failures.map((failure) => {
        const row = pending.find((item) => item.paperId === failure.paperId);
        return `${row?.submissionNumber ?? row?.paperTitle ?? 'A paper'}: ${failure.reason}.`;
      });
      done(
        failures.length > 0
          ? {
              tone: 'attention',
              text: `${answer.data.length} recorded. Not recorded, and still drafted: ${failures.join(' ')}`,
            }
          : {
              tone: 'good',
              text: `${answer.data.length} ${answer.data.length === 1 ? 'decision' : 'decisions'} recorded. No email has been sent; send them from Recorded.`,
            },
      );
    } catch (error) {
      setProblem(
        problemText(error, "We couldn't record the decisions. Your drafts are kept; try again."),
      );
    }
    setBusy(false);
  };

  // ---- Recorded ----
  const shownRecorded = rows.filter(
    (row) =>
      (!outcomeFilter || row.decision.outcome === outcomeFilter) &&
      matchesDelivery(row.state, emailFilter) &&
      matches(wanted, row.decision.paperTitle ?? '', row.decision.submissionNumber),
  );
  const unsent = rows.filter((row) => row.sendable);
  const targets = rows.filter(
    (row) => targetIds.includes(row.decision.id) && (busy || row.sendable),
  );
  const startBatch = (list: Row[]) => {
    setTargetIds(list.map((row) => row.decision.id));
    setProblem(null);
    setConfirming('sendAll');
  };
  const retryable = unsent.filter((row) =>
    receipt?.errors.some((error) => error.id === row.decision.id),
  );
  const failed = unsent.filter((row) => row.state !== 'NOT_SENT').length;
  const chosen = rows.find((row) => row.decision.id === openDecision) ?? null;
  const nameOf = (userId: string) =>
    loaded.data?.members.find((member) => member.userId === userId)?.name ?? 'A committee member';

  /** Sends one decision, or asks again for an email that failed. */
  const sendOne = async (row: Row) => {
    const log = latestLog(row.decision, logs ?? []);
    const markAccepted = () =>
      setAccepted((current) => ({ ...current, [row.decision.id]: log?.id ?? '' }));
    if (log && (row.state === 'FAILED' || row.state === 'BOUNCED')) {
      expectStatus(
        await api.messaging.resendNotification({
          params: { id: conferenceId, logId: log.id },
        }),
        200,
        "We couldn't send the email again.",
      );
      markAccepted();
      return;
    }
    const result = expectStatus(
      await api.review.notifyDecisions({
        params: { conferenceId, roundId: row.decision.roundId },
        body: { paperIds: [row.decision.paperId] },
      }),
      200,
      "We couldn't send the decision.",
    );
    if (result.notifiedCount !== 1)
      throw new Error('No new email was confirmed. Check the delivery log.');
    markAccepted();
  };

  const startSend = async (row: Row) => {
    setProblem(null);
    setRecipient(null);
    setConfirming('send');
    const log = latestLog(row.decision, logs ?? []);
    if (log && row.state !== 'NOT_SENT') {
      setRecipient(log.toEmail);
      return;
    }
    try {
      const fresh = expectStatus(
        await api.submission.getPaper({ params: { conferenceId, paperId: row.decision.paperId } }),
        200,
        "We couldn't load the paper.",
      );
      const authors = fresh.authorships ?? [];
      const to = (authors.find((author) => author.isCorresponding) ?? authors[0])?.email;
      if (to) setRecipient(to);
      else
        setProblem(
          "This paper has no corresponding author with an email address. Check the paper's authors before sending.",
        );
    } catch (error) {
      setProblem(problemText(error, "We couldn't load the paper."));
    }
  };

  const confirmSend = async () => {
    if (busy || !chosen?.sendable || !recipient) return;
    setProblem(null);
    setBusy(true);
    try {
      await sendOne(chosen);
      setReceipt(null);
      setConfirming(null);
      done({
        tone: 'good',
        text: `The decision email for ${recipient} is on its way. Its state is shown in the list.`,
      });
    } catch (error) {
      setProblem(problemText(error, "We couldn't send the decision."));
    }
    setBusy(false);
  };

  const sendAll = async () => {
    if (busy || !targets.length) return;
    setBusy(true);
    setProblem(null);
    setNote(null);
    const errors: { id: string; text: string }[] = [];
    for (const [index, row] of targets.entries()) {
      setProgressText(`Sending ${index + 1} of ${targets.length}…`);
      try {
        await sendOne(row);
      } catch (error) {
        errors.push({
          id: row.decision.id,
          text: `${row.decision.submissionNumber ?? row.decision.paperTitle ?? 'A paper'} · ${problemText(error, 'Check the delivery log before retrying.')}`,
        });
      }
    }
    setProgressText(null);
    setConfirming(null);
    setBusy(false);
    setReceipt({ sent: targets.length - errors.length, errors });
    loaded.reload();
  };
  const pendingCard = (key: PendingQueue, icon: string, detail: string) => ({
    icon,
    detail,
    label: PENDING_QUEUES[key],
    count: pending.filter((row) => inPendingQueue(key, row, minimum, drafts)).length,
    active: queue === key,
    select: () => go({ queue: queue === key ? null : key, paper: null }),
  });
  const deliveryCard = (state: Exclude<DeliveryFilter, ''>, icon: string, detail: string) => ({
    icon,
    detail,
    label: state === 'PROBLEMS' ? 'Delivery issues' : EMAIL_STATES[state],
    count: rows.filter((row) => matchesDelivery(row.state, state)).length,
    active: emailFilter === state,
    select: () => setEmailFilter(emailFilter === state ? '' : state),
  });
  const cards =
    view === 'pending'
      ? [
          pendingCard('AWAITING', 'Clock', 'Below the review target'),
          pendingCard(
            'DRAFTED',
            'My reviews',
            unsaved ? 'Keep this page open' : 'Kept in this tab',
          ),
          pendingCard('READY', 'Decisions', 'Enough reviews to decide'),
          {
            label: 'Outcomes',
            icon: 'Submissions',
            count: decisions.length,
            detail: 'View outcomes and email',
            active: false,
            select: () => go({ view: 'recorded', queue: null, paper: null }),
          },
        ]
      : logs === null
        ? [
            {
              label: 'All decisions',
              icon: 'Submissions',
              count: rows.length,
              detail: 'All review cycles',
              active: !emailFilter,
              select: () => setEmailFilter(''),
            },
            deliveryCard('UNKNOWN', 'Messages', 'Email log unavailable'),
          ]
        : [
            deliveryCard('NOT_SENT', 'Messages', 'No email sent yet'),
            deliveryCard('QUEUED', 'Clock', 'Waiting to send'),
            deliveryCard('SENT', 'Decisions', 'Sent to authors'),
            deliveryCard('PROBLEMS', 'Close', 'Failed or bounced'),
          ];
  const pendingColumns: Column<Progress>[] = [
    {
      key: 'paper',
      heading: 'Paper',
      cell: (row) => (
        <span className={styles.cell}>
          <span className={flow.strong}>{row.paperTitle}</span>
          <span className={flow.small}>
            {row.submissionNumber ?? 'No number'}
            {row.roundNumber && row.roundNumber > 1 ? ` · Cycle ${row.roundNumber}` : ''}
          </span>
        </span>
      ),
    },
    {
      key: 'reviews',
      heading: 'Reviews in',
      cell: (row) =>
        isReady(row, minimum) ? (
          <Badge tone="good">{reviewsIn(row, minimum)}</Badge>
        ) : (
          <Badge tone="late">{reviewsIn(row, minimum)}</Badge>
        ),
    },
    {
      key: 'draft',
      heading: 'Your draft',
      cell: (row) => {
        const kept = drafts[row.paperId];
        return kept?.outcome ? (
          <Badge tone="action">{outcomeLabel(kept.outcome)}, draft</Badge>
        ) : hasDraft(kept) ? (
          <Badge>Message drafted</Badge>
        ) : (
          <small className={work.noDraft}>—</small>
        );
      },
    },
    {
      key: 'details',
      heading: '',
      cell: (row) => <RowAction label={hasDraft(drafts[row.paperId]) ? 'Resume' : 'Review'} />,
    },
  ];

  const recordedColumns: Column<Row>[] = [
    {
      key: 'paper',
      heading: 'Paper',
      cell: ({ decision, current }) => (
        <span className={styles.cell}>
          <span className={flow.strong}>{decision.paperTitle ?? 'A paper'}</span>
          <span className={flow.small}>
            {decision.submissionNumber ?? 'No number'} · Cycle {decision.roundNumber ?? 1} ·{' '}
            {formatDay(decision.createdAt, timeZone)}
            {current ? '' : ' · an earlier cycle'}
          </span>
        </span>
      ),
    },
    {
      key: 'outcome',
      heading: 'Outcome',
      cell: ({ decision }) => (
        <Badge tone={outcomeTone(decision.outcome)}>{outcomeLabel(decision.outcome)}</Badge>
      ),
    },
    {
      key: 'email',
      heading: 'Email to the authors',
      cell: ({ state }) => <Badge tone={EMAIL_TONE[state]}>{EMAIL_STATES[state]}</Badge>,
    },
    { key: 'details', heading: '', cell: () => <RowAction label="View" /> },
  ];

  const option = OUTCOMES.find((item) => item.key === draft.outcome);

  return (
    <div className={work.page}>
      <PageHeader
        title="Decisions"
        lead={
          view === 'pending'
            ? 'Read reviews and record outcomes. Authors are notified separately.'
            : 'Check outcomes and send decision emails to authors.'
        }
      />

      <div className={work.tabs}>
        <ViewSwitch
          label="View"
          options={[
            { key: 'pending', label: `Pending ${pending.length}` },
            { key: 'recorded', label: `Recorded ${decisions.length}` },
          ]}
          current={view}
          onChange={(next) => {
            setNote(null);
            go({
              view: next === 'pending' ? null : next,
              queue: null,
              paper: null,
              decision: null,
            });
          }}
        />
      </div>
      <SummaryCards key={view} cards={cards} loading={loaded.state === 'loading'} />

      {note ? <Message tone={note.tone}>{note.text}</Message> : null}
      {atRisk ? (
        <Message tone="attention">
          Your drafts could not be kept in this browser. Keep this page open, or copy your text,
          until you have recorded them.
        </Message>
      ) : null}

      {view === 'pending' ? (
        <>
          <div className={work.filters}>
            <QueueChips
              label="Show papers"
              options={(Object.keys(PENDING_QUEUES) as PendingQueue[]).map((key) => ({
                key,
                label: PENDING_QUEUES[key],
                count: pending.filter((row) => inPendingQueue(key, row, minimum, drafts)).length,
              }))}
              current={queue}
              onChange={(next) => go({ queue: next === 'ALL' ? null : next, paper: null })}
            />
            <ListSearch label="Search by title or number" value={typed} onChange={setTyped} />
          </div>

          <div className={styles.split}>
            <div className={work.list}>
              <DataList
                caption="Papers waiting for a decision"
                columns={pendingColumns}
                rows={shownPending}
                rowKey={(row) => row.paperId}
                selectedKey={openPaper}
                onSelect={(row) => go({ paper: row.paperId === openPaper ? null : row.paperId })}
                loading={loaded.state === 'loading'}
                empty={
                  pending.length === 0 ? (
                    <EmptyState
                      illustration="allDone"
                      title="No paper is waiting for a decision"
                      text={
                        decisions.length > 0
                          ? 'Open Recorded to send the outcomes to the authors.'
                          : 'Papers appear here while they are in review.'
                      }
                    />
                  ) : (
                    <EmptyState
                      illustration={wanted ? 'noResults' : 'allDone'}
                      title={wanted ? 'No papers match' : 'Nothing in this queue'}
                      text={
                        wanted
                          ? 'Try part of the title or the paper number.'
                          : 'No paper is in this state right now.'
                      }
                    />
                  )
                }
              />
            </div>

            {paper ? (
              <SidePanel
                key={paper.paperId}
                kicker={`${paper.submissionNumber ?? 'No number'} · Review cycle ${paper.roundNumber ?? 1}`}
                title={paper.paperTitle}
                onClose={() => go({ paper: null })}
              >
                <div className={styles.sheetBody}>
                  <div className={styles.sheetTop}>
                    <Badge tone={isReady(paper, minimum) ? 'good' : 'late'}>
                      {isReady(paper, minimum) ? 'Ready to decide' : 'Still waiting for reviews'}
                    </Badge>
                    <ButtonLink kind="quiet" href={`/c/${conferenceId}/papers/${paper.paperId}`}>
                      Open the paper page
                    </ButtonLink>
                  </div>
                  {paper.cycleId ? (
                    <Evidence
                      conferenceId={conferenceId}
                      paperId={paper.paperId}
                      cycleId={paper.cycleId}
                      share={shareFor(paper.paperId, paper.cycleId)}
                      timeZone={timeZone}
                      onShared={(text) => done({ tone: 'good', text })}
                    />
                  ) : (
                    <p className={flow.small}>
                      Nobody has been asked to review this paper, so there are no reviews to read.
                    </p>
                  )}

                  <div className={styles.sheetDecide}>
                    <h3 className={styles.sheetHead}>
                      <span className={styles.sheetStep} aria-hidden="true">
                        2
                      </span>
                      Record your decision
                    </h3>
                    {!isReady(paper, minimum) ? (
                      <Message tone="attention">
                        {(paper.warning ?? `This paper has ${reviewsIn(paper, minimum)}`).replace(
                          /\.?$/,
                          '.',
                        )}{' '}
                        You can still decide on what is there.
                      </Message>
                    ) : null}
                    <OptionCards
                      legend="Outcome"
                      options={outcomes.map((item) => ({
                        value: item.key,
                        label: item.label,
                        text: item.next,
                      }))}
                      value={draft.outcome}
                      onChange={(outcome) => write(paper, { outcome })}
                    />
                    <TextArea
                      label="Message to the authors (optional)"
                      hint="The committee's reasons. It goes into the decision email."
                      rows={5}
                      maxLength={10000}
                      value={draft.message}
                      onChange={(event) => write(paper, { message: event.target.value })}
                    />
                    <p className={flow.small}>
                      {hasDraft(drafts[paper.paperId])
                        ? unsaved
                          ? 'This draft is not kept. Record it before you leave the page.'
                          : 'Draft kept in this browser tab. The authors cannot see it.'
                        : 'Recording does not email anyone. You send the outcome from Recorded.'}
                    </p>
                    <div className={flow.row}>
                      <Button
                        kind="main"
                        disabled={!draft.outcome}
                        onClick={() => {
                          setProblem(null);
                          setConfirming('one');
                        }}
                      >
                        {draft.outcome
                          ? `Record ${outcomeLabel(draft.outcome)}`
                          : 'Record decision'}
                      </Button>
                      {hasDraft(drafts[paper.paperId]) ? (
                        <Button kind="quiet" onClick={() => forget([paper.paperId])}>
                          Discard draft
                        </Button>
                      ) : null}
                    </div>
                  </div>
                </div>
              </SidePanel>
            ) : null}
          </div>

          {drafted.length > 1 ? (
            <div className={styles.draftBar} role="status">
              <span>
                <span className={flow.strong}>{drafted.length} papers have a drafted outcome.</span>{' '}
                Nothing is recorded yet.
              </span>
              <Button
                kind="main"
                onClick={() => {
                  setProblem(null);
                  setConfirming('all');
                }}
              >
                Review and record all
              </Button>
            </div>
          ) : null}
        </>
      ) : (
        <>
          {receipt ? (
            <div className={receipt.errors.length ? x.results : x.strip}>
              <div role="status">
                <small>Last email batch</small>
                <strong>
                  {receipt.sent} accepted for delivery · {receipt.errors.length} unconfirmed
                </strong>
              </div>
              {retryable.length ? (
                <Button kind="second" onClick={() => startBatch(retryable)}>
                  Review and retry {retryable.length}
                </Button>
              ) : null}
              <Button kind="quiet" onClick={() => setReceipt(null)}>
                Dismiss
              </Button>
              {receipt.errors.length ? (
                <details open>
                  <summary>Check these decisions</summary>
                  <ul className={x.batch}>
                    {receipt.errors.map((error) => (
                      <li key={error.id}>{error.text}</li>
                    ))}
                  </ul>
                </details>
              ) : null}
            </div>
          ) : null}
          {unsent.length > retryable.length ? (
            <Message tone="attention">
              {unsent.length} {unsent.length === 1 ? 'decision has' : 'decisions have'} not reached
              the authors.{' '}
              {failed > 0
                ? `${failed} failed or bounced and can be sent again.`
                : 'Authors cannot see an outcome until its email is sent.'}{' '}
              <Button kind="quiet" onClick={() => startBatch(unsent)}>
                Send all {unsent.length}
              </Button>
            </Message>
          ) : null}
          {logs === null && decisions.length > 0 ? (
            <Message tone="attention">
              We couldn&apos;t read the email log, so nothing is offered for sending: an author must
              not get the same decision twice.{' '}
              <Button kind="quiet" onClick={loaded.reload}>
                Check again
              </Button>
            </Message>
          ) : null}

          <div className={work.controls}>
            <ListSearch label="Search by title or number" value={typed} onChange={setTyped} />
            <SelectField
              label="Outcome"
              value={outcomeFilter}
              onChange={(event) => setOutcomeFilter(event.target.value as Outcome | '')}
            >
              <option value="">All outcomes</option>
              {OUTCOMES.map((item) => (
                <option key={item.key} value={item.key}>
                  {item.label}
                </option>
              ))}
            </SelectField>
            <SelectField
              label="Email"
              value={emailFilter}
              onChange={(event) => setEmailFilter(event.target.value as DeliveryFilter)}
            >
              <option value="">Any email status</option>
              <option value="PROBLEMS">Failed or bounced</option>
              {(Object.keys(EMAIL_STATES) as EmailState[]).map((key) => (
                <option key={key} value={key}>
                  {EMAIL_STATES[key]}
                </option>
              ))}
            </SelectField>
            <Button kind="second" onClick={loaded.reload}>
              Check again
            </Button>
          </div>

          <div className={styles.split}>
            <div className={work.list}>
              <DataList
                caption="Recorded decisions"
                columns={recordedColumns}
                rows={shownRecorded}
                rowKey={(row) => row.decision.id}
                selectedKey={openDecision}
                onSelect={(row) => {
                  setEditing(null);
                  go({ decision: row.decision.id === openDecision ? null : row.decision.id });
                }}
                loading={loaded.state === 'loading'}
                empty={
                  <EmptyState
                    illustration={decisions.length === 0 ? 'allDone' : 'noResults'}
                    title={
                      decisions.length === 0 ? 'No decision recorded yet' : 'No decisions match'
                    }
                    text={
                      decisions.length === 0
                        ? 'Record outcomes under Pending. They appear here, ready to send.'
                        : 'Try another search, outcome or email state.'
                    }
                  />
                }
              />
              {decisions.length > 0 ? (
                <p className={flow.small}>
                  {shownRecorded.length} of {decisions.length} recorded decisions. Earlier review
                  cycles are included.
                </p>
              ) : null}
            </div>

            {chosen ? (
              <SidePanel
                key={chosen.decision.id}
                kicker={`${chosen.decision.submissionNumber ?? 'No number'} · Review cycle ${chosen.decision.roundNumber ?? 1}`}
                title={chosen.decision.paperTitle ?? 'A paper'}
                onClose={() => go({ decision: null })}
              >
                <div className={styles.sheetBody}>
                  <div className={styles.sheetTop}>
                    <div className={flow.row}>
                      <Badge tone={outcomeTone(chosen.decision.outcome)}>
                        {outcomeLabel(chosen.decision.outcome)}
                      </Badge>
                      <Badge tone={EMAIL_TONE[chosen.state]}>{EMAIL_STATES[chosen.state]}</Badge>
                    </div>
                    <ButtonLink
                      kind="quiet"
                      href={`/c/${conferenceId}/papers/${chosen.decision.paperId}`}
                    >
                      Open the paper page
                    </ButtonLink>
                  </div>
                  <p className={flow.small}>
                    Recorded by {nameOf(chosen.decision.decidedById)} on{' '}
                    {formatDay(chosen.decision.createdAt, timeZone)}.
                    {chosen.current ? '' : ' This is the decision of an earlier review cycle.'}
                  </p>

                  <div className={styles.sheetDecide}>
                    <h3 className={styles.sheetHead}>Message to the authors</h3>
                    {editing !== null ? (
                      <MessageEditor
                        conferenceId={conferenceId}
                        decision={chosen.decision}
                        onClose={() => setEditing(null)}
                        onSaved={() => {
                          setEditing(null);
                          done({ tone: 'good', text: 'The message to the authors is saved.' });
                        }}
                      />
                    ) : (
                      <>
                        <p className={styles.prose}>
                          {chosen.decision.rationale ||
                            (chosen.decision.notifiedAt
                              ? 'No message was included.'
                              : 'No message yet. The email would go out without the committee’s reasons.')}
                        </p>
                        {chosen.sendable && !chosen.decision.notifiedAt ? (
                          <div>
                            <Button kind="second" onClick={() => setEditing(chosen.decision.id)}>
                              {chosen.decision.rationale ? 'Edit message' : 'Add a message'}
                            </Button>
                          </div>
                        ) : chosen.decision.notifiedAt ? (
                          <p className={flow.small}>
                            It has been sent to the authors, so it can no longer be changed.
                          </p>
                        ) : null}
                      </>
                    )}

                    {chosen.sendable ? (
                      <div>
                        <Button kind="main" onClick={() => void startSend(chosen)}>
                          {chosen.state === 'NOT_SENT' ? 'Send to the authors' : 'Send again'}
                        </Button>
                      </div>
                    ) : null}
                  </div>

                  <Evidence
                    conferenceId={conferenceId}
                    paperId={chosen.decision.paperId}
                    cycleId={chosen.decision.roundId}
                    share={shareFor(chosen.decision.paperId, chosen.decision.roundId)}
                    timeZone={timeZone}
                    onShared={(text) => done({ tone: 'good', text })}
                  />
                </div>
              </SidePanel>
            ) : null}
          </div>
        </>
      )}

      {confirming === 'one' && paper && draft.outcome ? (
        <Modal
          open
          kicker="No email is sent"
          title="Record this decision?"
          onClose={() => setConfirming(null)}
          actions={
            <>
              <Button kind="second" onClick={() => setConfirming(null)}>
                Keep editing
              </Button>
              <Button kind="main" busy={busy} onClick={() => void record()}>
                Record {outcomeLabel(draft.outcome)}
              </Button>
            </>
          }
        >
          <p className={flow.text}>
            <span className={flow.strong}>{outcomeLabel(draft.outcome)}</span> for “
            {paper.paperTitle}”. {option?.next} Once recorded, the outcome cannot be changed here.
          </p>
          {!isReady(paper, minimum) ? (
            <Message tone="attention">This paper has {reviewsIn(paper, minimum)}.</Message>
          ) : null}
          {unshared(paper.paperId, paper.cycleId) ? (
            <Message tone="attention">
              The authors cannot read every review yet. Recording does not share the reviews.
            </Message>
          ) : null}
          <p className={styles.prose}>{draft.message.trim() || 'No message to the authors.'}</p>
          {problem ? <Message tone="danger">{problem}</Message> : null}
        </Modal>
      ) : null}

      {confirming === 'all' ? (
        <Modal
          open
          kicker="No email is sent"
          title="Record these decisions?"
          onClose={() => setConfirming(null)}
          actions={
            <>
              <Button kind="second" onClick={() => setConfirming(null)}>
                Keep editing
              </Button>
              <Button kind="main" busy={busy} onClick={() => void recordAll()}>
                Record {batch.length} decisions
              </Button>
            </>
          }
        >
          <div className={x.summary}>
            <div>
              <small>Committee record only</small>
              <strong>{batch.length} decisions · No emails</strong>
              {drafted.length > batch.length ? (
                <small>
                  {drafted.length - batch.length} remaining drafts will stay in this tab for the
                  next batch.
                </small>
              ) : null}
            </div>
          </div>
          <ul className={x.batch}>
            {batch.map((row) => (
              <li key={row.paperId}>
                <span className={flow.strong}>{outcomeLabel(drafts[row.paperId]!.outcome!)}</span>:{' '}
                {row.paperTitle}
                {isReady(row, minimum) ? '' : ` (${reviewsIn(row, minimum)})`}
                {drafts[row.paperId]!.message.trim() ? '' : ', no message'}
              </li>
            ))}
          </ul>
          <p className={flow.small}>
            Once recorded, an outcome cannot be changed here. Recording does not share the reviews
            with the authors.
          </p>
          {problem ? <Message tone="danger">{problem}</Message> : null}
        </Modal>
      ) : null}

      {confirming === 'send' && chosen ? (
        <Modal
          open
          kicker="The authors will see the outcome"
          title={chosen.state === 'NOT_SENT' ? 'Send this decision?' : 'Send this decision again?'}
          onClose={() => setConfirming(null)}
          actions={
            <>
              <Button kind="second" onClick={() => setConfirming(null)}>
                Cancel
              </Button>
              <Button
                kind="main"
                busy={busy}
                disabled={!recipient}
                onClick={() => void confirmSend()}
              >
                Send the decision
              </Button>
            </>
          }
        >
          <p className={flow.text}>
            <span className={flow.strong}>{outcomeLabel(chosen.decision.outcome)}</span> for “
            {chosen.decision.paperTitle}”. To: {recipient ?? 'looking up the corresponding author…'}
          </p>
          <p className={flow.small}>
            The email is sent straight away, and the message can no longer be changed. Comments
            written for the committee are never included.
          </p>
          {unshared(chosen.decision.paperId, chosen.decision.roundId) ? (
            <Message tone="attention">
              The authors cannot read every review yet. Sending the decision does not share the
              reviews.
            </Message>
          ) : null}
          <p className={styles.prose}>
            {chosen.decision.rationale || 'No message to the authors.'}
          </p>
          {problem ? <Message tone="danger">{problem}</Message> : null}
        </Modal>
      ) : null}

      {confirming === 'sendAll' ? (
        <Modal
          open
          kicker="The authors will see the outcomes"
          title={`Send ${targets.length} ${targets.length === 1 ? 'decision' : 'decisions'}?`}
          onClose={() => (busy ? undefined : setConfirming(null))}
          actions={
            <>
              <Button kind="second" disabled={busy} onClick={() => setConfirming(null)}>
                Cancel
              </Button>
              <Button
                kind="main"
                disabled={!targets.length}
                busy={busy}
                onClick={() => void sendAll()}
              >
                {progressText ?? `Send ${targets.length}`}
              </Button>
            </>
          }
        >
          <p className={flow.text}>
            The selection covers the whole conference, regardless of filters. New emails go to
            corresponding authors. Retries use the original email address. Sent messages cannot be
            edited.
          </p>
          <div className={x.alert}>
            <div>
              <small>New emails</small>
              <strong>{targets.filter((row) => row.state === 'NOT_SENT').length}</strong>
            </div>
            <div>
              <small>Retries</small>
              <strong>{targets.filter((row) => row.state !== 'NOT_SENT').length}</strong>
            </div>
          </div>
          <ul className={x.batch}>
            {targets.map((row) => (
              <li key={row.decision.id}>
                <span className={flow.strong}>{outcomeLabel(row.decision.outcome)}</span>:{' '}
                {row.decision.paperTitle}
                {row.state === 'NOT_SENT' ? '' : ' (sending again)'}
                {row.decision.rationale ? '' : ', no message'}
              </li>
            ))}
          </ul>
          {problem ? <Message tone="danger">{problem}</Message> : null}
        </Modal>
      ) : null}
    </div>
  );
}

/** Changing the message of a decision that has not been sent yet. */
function MessageEditor({
  conferenceId,
  decision,
  onClose,
  onSaved,
}: {
  conferenceId: string;
  decision: Decision;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [text, setText] = useState(decision.rationale ?? '');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const changed = text.trim() !== (decision.rationale ?? '');

  const save = async () => {
    if (busy || !changed) return;
    setProblem(null);
    setBusy(true);
    try {
      expectStatus(
        await api.review.updateDecisionRationale({
          params: { conferenceId, decisionId: decision.id },
          body: { rationale: text.trim() || null, version: decision.version },
        }),
        200,
        "We couldn't save the message. Try again.",
      );
      onSaved();
    } catch (error) {
      setProblem(problemText(error, "We couldn't save the message. Try again."));
      setBusy(false);
    }
  };

  return (
    <div className={flow.stack}>
      <TextArea
        label="Message to the authors"
        hint="The committee's reasons. It goes into the decision email."
        rows={5}
        maxLength={10000}
        value={text}
        onChange={(event) => setText(event.target.value)}
      />
      {problem ? <Message tone="danger">{problem}</Message> : null}
      <div className={flow.row}>
        <Button kind="main" busy={busy} disabled={!changed} onClick={() => void save()}>
          Save message
        </Button>
        <Button kind="quiet" onClick={onClose}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
