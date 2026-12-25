'use client';

import { LoadFailure } from '@/components/load-failure';
import { useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import type { z } from 'zod';
import type { reviewerDigestPreviewSchema } from '@openconferences/schemas';
import {
  Badge,
  Button,
  Choice,
  DataList,
  EmptyState,
  Message,
  Modal,
  PageHeader,
  QueueChips,
  SelectField,
  TextField,
  ViewSwitch,
  type Column,
} from '@/components';
import { ApiProblem, api, expectStatus, problemText } from '@/lib/browser-api';
import { formatDay } from '@/lib/submit-link';
import { useLoad } from '@/lib/use-load';
import {
  PAPER_QUEUES,
  REVIEWER_QUEUES,
  addToDraft,
  draftKey,
  draftWarnings,
  groupDraft,
  workloadWords,
  removeFromDraft,
  squaresFor,
  squaresInWords,
  SQUARE_WORDS,
  type DraftItem,
  type PaperQueue,
  type PaperRow,
  type ReviewerQueue,
  type ReviewerRow,
  type Square,
} from '@/lib/workspace';
import { useConference } from '@/shell/conference-shell';
import { SummaryCards, ListSearch, RowAction, Initials } from './work-list';
import work from './work-list.module.css';
import { Glyph } from '@/components/glyph';
import flow from '@/flow/flow.module.css';
import { PaperPanel, ReviewerPanel } from './review-panels';
import styles from './running.module.css';

type View = 'papers' | 'reviewers';
type Note = { tone: 'good' | 'danger' | 'attention'; text: string } | null;
type Preview = z.infer<typeof reviewerDigestPreviewSchema>;

const SQUARE_CLASS: Record<Square, string | undefined> = {
  in: styles.squareIn,
  waiting: styles.squareWaiting,
  overdue: styles.squareOverdue,
  draft: styles.squareDraft,
  empty: undefined,
};

function Squares({ squares }: { squares: ReadonlyArray<Square> }) {
  return (
    <span className={styles.squares} role="img" aria-label={squaresInWords(squares)}>
      {squares.map((square, index) => (
        <span key={index} className={`${styles.square} ${SQUARE_CLASS[square] ?? ''}`} />
      ))}
    </span>
  );
}

function Legend() {
  return (
    <ul className={styles.legend} aria-label="What the squares mean">
      {(['in', 'waiting', 'overdue', 'draft', 'empty'] as Square[]).map((square) => (
        <li key={square}>
          <span className={`${styles.square} ${SQUARE_CLASS[square] ?? ''}`} aria-hidden="true" />
          {SQUARE_WORDS[square]}
        </li>
      ))}
    </ul>
  );
}

function end(day: string): string {
  return new Date(`${day}T23:59:59`).toISOString();
}

/**
 * The one reminder flow: choose which of a reviewer's outstanding papers to
 * mention, read the email, then send it. One email lists all of them.
 */
function Reminder({
  conferenceId,
  reviewer,
  onClose,
  onSent,
}: {
  conferenceId: string;
  reviewer: ReviewerRow;
  onClose: () => void;
  onSent: (note: Note) => void;
}) {
  const outstanding = reviewer.assignments.filter(
    (assignment) =>
      assignment.canIntervene &&
      (assignment.workState === 'NOT_STARTED' || assignment.workState === 'DRAFT'),
  );
  const [ticked, setTicked] = useState<Set<string>>(new Set(outstanding.map((a) => a.id)));
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const targets = outstanding
    .filter((assignment) => ticked.has(assignment.id))
    .map((assignment) => ({ id: assignment.id, version: assignment.version }));
  const params = { conferenceId, reviewerUserId: reviewer.userId };

  const fail = (error: unknown) =>
    setProblem(
      error instanceof ApiProblem && error.code === 'MODULE_OFF'
        ? 'One email that lists several papers needs the "Reminder digests" feature, which is switched off for this conference. Use Remind beside each paper instead.'
        : problemText(error, "We couldn't prepare the reminder. Try again."),
    );

  const read = async () => {
    if (busy || targets.length === 0) return;
    setProblem(null);
    setBusy(true);
    try {
      setPreview(
        expectStatus(
          await api.review.previewReviewerDigest({ params, body: { assignments: targets } }),
          200,
          "We couldn't prepare the reminder. Try again.",
        ),
      );
    } catch (error) {
      fail(error);
    }
    setBusy(false);
  };

  const send = async () => {
    if (busy || !preview) return;
    setProblem(null);
    setBusy(true);
    try {
      const sent = expectStatus(
        await api.review.sendReviewerDigest({
          params,
          body: {
            assignments: targets,
            requestId: crypto.randomUUID(),
            previewToken: preview.previewToken,
          },
        }),
        200,
        "We couldn't send the reminder. Try again.",
      );
      onSent({
        tone: sent.status === 'SUPPRESSED' || sent.status === 'FAILED' ? 'attention' : 'good',
        text: sent.alreadyRequested
          ? `${reviewer.name} was already sent a reminder today.`
          : `A reminder listing ${sent.assignmentCount} ${sent.assignmentCount === 1 ? 'paper' : 'papers'} is on its way to ${reviewer.name}.`,
      });
    } catch (error) {
      fail(error);
      setPreview(null);
    }
    setBusy(false);
  };

  return (
    <Modal
      open
      kicker={preview ? 'Step 2 of 2' : 'Step 1 of 2'}
      title={preview ? 'Read the email, then send it' : `Remind ${reviewer.name}`}
      onClose={onClose}
      actions={
        preview ? (
          <>
            <Button kind="second" onClick={() => setPreview(null)}>
              Back
            </Button>
            <Button kind="main" busy={busy} onClick={() => void send()}>
              Send the reminder
            </Button>
          </>
        ) : (
          <>
            <Button kind="second" onClick={onClose}>
              Cancel
            </Button>
            <Button
              kind="main"
              busy={busy}
              disabled={targets.length === 0}
              onClick={() => void read()}
            >
              Read the email
            </Button>
          </>
        )
      }
    >
      {preview ? (
        <>
          <p className={flow.small}>
            To {preview.recipient}. {preview.dailyLimit}
          </p>
          <span className={flow.strong}>{preview.subject}</span>
          <p className={styles.prose}>{preview.text}</p>
        </>
      ) : (
        <>
          <p className={flow.text}>
            One email lists the papers you tick, each with its date. A reviewer gets at most one
            such reminder a day.
          </p>
          {outstanding.map((assignment) => (
            <Choice
              key={assignment.id}
              label={`${assignment.paperTitle}${assignment.overdue ? ' (overdue)' : ''}`}
              checked={ticked.has(assignment.id)}
              onChange={(event) => {
                const next = new Set(ticked);
                if (event.target.checked) next.add(assignment.id);
                else next.delete(assignment.id);
                setTicked(next);
              }}
            />
          ))}
        </>
      )}
      {problem ? <Message tone="danger">{problem}</Message> : null}
    </Modal>
  );
}

/** The final confirmation of the draft: by reviewer, with warnings, dates, and a button that carries the count. */
function ConfirmDraft({
  draft,
  rows,
  reviewers,
  minimum,
  busy,
  problem,
  onDate,
  onRemove,
  onConfirm,
  onClose,
}: {
  draft: ReadonlyArray<DraftItem>;
  rows: ReadonlyArray<PaperRow>;
  reviewers: ReadonlyArray<ReviewerRow>;
  minimum: number;
  busy: boolean;
  problem: string | null;
  onDate: (item: DraftItem, day: string) => void;
  onRemove: (item: DraftItem) => void;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const groups = groupDraft(draft, reviewers);
  const warnings = draftWarnings(draft, rows, reviewers, minimum);
  return (
    <Modal
      open
      kicker="Nothing is saved or emailed yet"
      title="Confirm these assignments"
      onClose={onClose}
      actions={
        <>
          <Button kind="second" onClick={onClose}>
            Keep editing
          </Button>
          <Button kind="main" busy={busy} disabled={draft.length === 0} onClick={onConfirm}>
            Assign {draft.length} {draft.length === 1 ? 'paper' : 'papers'}
          </Button>
        </>
      }
    >
      {warnings.length > 0 ? (
        <Message tone="attention">
          Worth a look first:
          <ul className={flow.list}>
            {warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        </Message>
      ) : null}
      {groups.map((group) => (
        <div key={group.reviewerUserId} className={styles.draftGroup}>
          <div className={flow.spread}>
            <span>
              <span className={flow.strong}>{group.reviewerName}</span>
              {group.reviewerEmail ? (
                <span className={styles.load}>{group.reviewerEmail}</span>
              ) : null}
            </span>
            <span className={flow.small}>{workloadWords(group.before, group.after)}</span>
          </div>
          {group.items.map((item) => (
            <div key={draftKey(item)} className={flow.spread}>
              <span className={flow.grow}>{item.paperTitle}</span>
              <TextField
                label="Review by"
                type="date"
                value={item.dueAt ? item.dueAt.slice(0, 10) : ''}
                onChange={(event) => onDate(item, event.target.value)}
              />
              <Button kind="quiet" onClick={() => onRemove(item)}>
                Remove
              </Button>
            </div>
          ))}
        </div>
      ))}
      <p className={flow.small}>
        Leave a date empty for the usual review date. Each reviewer gets one email listing their new
        papers. A paper someone may not review, for example because of a conflict of interest, is
        refused and stays in your draft.
      </p>
      {problem ? <Message tone="danger">{problem}</Message> : null}
    </Modal>
  );
}

/**
 * Reviews: the reviewer assignment workspace (decision D21). One page, two
 * views of the same assignments, details beside the list, and assigning
 * through a draft that is confirmed once.
 */
export function Reviews() {
  const conference = useConference();
  const router = useRouter();
  const params = useSearchParams();
  const timeZone = conference.timeZone ?? null;
  const base = `/c/${conference.id}/reviews`;

  const view: View = params.get('view') === 'reviewers' ? 'reviewers' : 'papers';
  const queueParam = params.get('queue') ?? 'ALL';
  const paperQueue = (queueParam in PAPER_QUEUES ? queueParam : 'ALL') as PaperQueue;
  const reviewerQueue = (queueParam in REVIEWER_QUEUES ? queueParam : 'ALL') as ReviewerQueue;
  const openPaper = params.get('paper');
  const openReviewer = params.get('reviewer');

  const [typed, setTyped] = useState('');
  const [track, setTrack] = useState('');
  const [sort, setSort] = useState<'attention' | 'name' | 'load'>('attention');
  const [note, setNote] = useState<Note>(null);
  const [draft, setDraft] = useState<DraftItem[]>([]);
  const [confirming, setConfirming] = useState(false);
  const [reminding, setReminding] = useState<ReviewerRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [refused, setRefused] = useState<string[]>([]);

  // The draft survives leaving the page, on this device, until it is confirmed.
  const storageKey = `oc:assignment-draft:${conference.id}`;
  useEffect(() => {
    try {
      const kept = window.sessionStorage.getItem(storageKey);
      if (kept) setDraft(JSON.parse(kept) as DraftItem[]);
    } catch {
      // Storage can be unavailable; the draft then lasts as long as the page.
    }
  }, [storageKey]);
  const keep = (next: DraftItem[]) => {
    setDraft(next);
    try {
      window.sessionStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      // As above.
    }
  };

  const loaded = useLoad(
    async () => {
      const [papers, people] = await Promise.all([
        api.review.getCoordination({
          params: { conferenceId: conference.id },
          query: { currentOnly: 'true' },
        }),
        api.review.getReviewerOverview({
          params: { conferenceId: conference.id },
          query: { history: 'CURRENT' },
        }),
      ]);
      return {
        papers: expectStatus(papers, 200, "We couldn't load the reviews."),
        people: expectStatus(people, 200, "We couldn't load the reviewers."),
      };
    },
    [conference.id],
    { remember: 'reviews' },
  );

  const go = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params.toString());
    for (const [key, value] of Object.entries(changes)) {
      if (value === null) next.delete(key);
      else next.set(key, value);
    }
    const query = next.toString();
    router.replace(query ? `${base}?${query}` : base, { scroll: false });
  };

  const done = (result: Note) => {
    setNote(result);
    loaded.reload();
  };

  if (loaded.state === 'failed') return <LoadFailure {...loaded} />;

  const rows = loaded.data?.papers.data ?? [];
  const summary = loaded.data?.papers.summary;
  const minimum = loaded.data?.papers.minimumReviews ?? 1;
  const reviewers = loaded.data?.people.data ?? [];
  const wanted = typed.trim().toLowerCase();
  const tracks = [...new Map(rows.map((row) => [row.trackId, row.trackName])).entries()];

  const shownPapers = rows.filter(
    (row) =>
      PAPER_QUEUES[paperQueue].has(row) &&
      (!track || row.trackId === track) &&
      (!wanted ||
        row.paperTitle.toLowerCase().includes(wanted) ||
        (row.submissionNumber ?? '').toLowerCase().includes(wanted)),
  );
  const shownReviewers = reviewers
    .filter(
      (person) =>
        REVIEWER_QUEUES[reviewerQueue].has(person) &&
        (!wanted ||
          person.name.toLowerCase().includes(wanted) ||
          (person.researchFields ?? []).some((field) => field.toLowerCase().includes(wanted))),
    )
    .sort((a, b) =>
      sort === 'name'
        ? a.name.localeCompare(b.name)
        : sort === 'load'
          ? b.assigned - a.assigned || a.name.localeCompare(b.name)
          : b.overdue - a.overdue || b.remaining - a.remaining || a.name.localeCompare(b.name),
    );
  const paper = rows.find((row) => row.paperId === openPaper) ?? null;
  const person = reviewers.find((row) => row.userId === openReviewer) ?? null;

  const confirm = async () => {
    if (busy || draft.length === 0) return;
    setProblem(null);
    setBusy(true);
    try {
      const result = expectStatus(
        await api.review.assignMany({
          params: { conferenceId: conference.id },
          body: {
            items: draft.map((item) => ({
              paperId: item.paperId,
              reviewerUserId: item.reviewerUserId,
              ...(item.dueAt ? { dueAt: item.dueAt } : {}),
            })),
          },
        }),
        200,
        "We couldn't save the assignments. Nothing was changed; try again.",
      );
      // Rows that were refused stay in the draft, each with its reason.
      const left: DraftItem[] = [];
      const reasons: string[] = [];
      result.data.forEach((row) => {
        if (row.outcome !== 'REFUSED') return;
        const item = draft.find((candidate) => draftKey(candidate) === draftKey(row));
        if (!item) return;
        left.push(item);
        reasons.push(`${item.reviewerName} on “${item.paperTitle}”: ${row.message}.`);
      });
      keep(left);
      setRefused(reasons);
      setConfirming(false);
      const saved = result.data.length - left.length;
      done(
        saved > 0
          ? {
              tone: 'good',
              text: `${saved} ${saved === 1 ? 'paper is' : 'papers are'} assigned, and ${result.reviewersEmailed} ${result.reviewersEmailed === 1 ? 'reviewer has' : 'reviewers have'} been emailed.`,
            }
          : null,
      );
    } catch (error) {
      setProblem(
        problemText(error, "We couldn't save the assignments. Nothing was changed; try again."),
      );
    }
    setBusy(false);
  };

  const download = async () => {
    try {
      const file = expectStatus(
        await api.review.exportAssignments({ params: { conferenceId: conference.id } }),
        200,
        "We couldn't make the export.",
      );
      const link = document.createElement('a');
      link.href = URL.createObjectURL(new Blob([file.csv], { type: 'text/csv' }));
      link.download = file.filename;
      link.click();
      URL.revokeObjectURL(link.href);
    } catch (error) {
      setNote({ tone: 'danger', text: problemText(error, "We couldn't make the export.") });
    }
  };

  const paperCard = (key: PaperQueue, icon: string, detail: string) => ({
    icon,
    detail,
    label: PAPER_QUEUES[key].label,
    count: rows.filter(PAPER_QUEUES[key].has).length,
    active: paperQueue === key,
    select: () => go({ queue: paperQueue === key ? null : key, paper: null }),
  });
  const reviewerCard = (key: ReviewerQueue, icon: string, detail: string) => ({
    icon,
    detail,
    label: REVIEWER_QUEUES[key].label,
    count: reviewers.filter(REVIEWER_QUEUES[key].has).length,
    active: reviewerQueue === key,
    select: () => go({ queue: reviewerQueue === key ? null : key, reviewer: null }),
  });
  const cards =
    view === 'papers'
      ? [
          paperCard('NEEDS_REVIEWERS', 'People', 'Papers with open slots'),
          paperCard('OVERDUE', 'Clock', 'Papers past a review deadline'),
          paperCard('READY_TO_DECIDE', 'Decisions', 'Review target met'),
          paperCard('DECLINED', 'Close', 'Papers with a decline'),
        ]
      : [
          reviewerCard('OVERDUE', 'Clock', 'Reviewers past a deadline'),
          reviewerCard('DUE_SOON', 'Reviews', 'Reviewers due soon'),
          reviewerCard('ALL_SUBMITTED', 'Decisions', 'No reviews left to write'),
          reviewerCard('NO_PAPERS', 'People', 'Without an assignment'),
        ];
  const paperColumns: Column<PaperRow>[] = [
    {
      key: 'paper',
      heading: 'Paper',
      cell: (row) => (
        <span className={styles.cell}>
          <span className={flow.strong}>{row.paperTitle}</span>
          <span className={flow.small}>
            {row.submissionNumber ?? 'No number'}
            {tracks.length > 1 ? ` · ${row.trackName}` : ''}
            {row.roundNumber && row.roundNumber > 1 ? ` · Cycle ${row.roundNumber}` : ''}
          </span>
        </span>
      ),
    },
    {
      key: 'reviews',
      heading: 'Reviews',
      cell: (row) => (
        <Squares
          squares={squaresFor(
            row,
            minimum,
            draft.filter((item) => item.paperId === row.paperId).length,
          )}
        />
      ),
    },
    {
      key: 'state',
      heading: 'Status',
      cell: (row) =>
        row.readyForDecision ? (
          <Badge tone="good">Ready to decide</Badge>
        ) : row.overdueReviewCount > 0 ? (
          <Badge tone="danger">{row.overdueReviewCount} overdue</Badge>
        ) : row.needsReviewers ? (
          <Badge tone="late">Needs reviewers</Badge>
        ) : (row.declinedCount ?? 0) > 0 ? (
          <Badge tone="late">Declined</Badge>
        ) : (
          <Badge>In progress</Badge>
        ),
    },
    {
      key: 'details',
      heading: '',
      cell: (row) => <RowAction label={row.needsReviewers ? 'Assign' : 'View'} />,
    },
  ];

  const reviewerColumns: Column<ReviewerRow>[] = [
    {
      key: 'reviewer',
      heading: 'Reviewer',
      cell: (row) => (
        <span className={work.person}>
          <Initials name={row.name} />
          <span className={styles.cell}>
            <span className={flow.strong}>{row.name}</span>
            <span className={flow.small}>
              {(row.researchFields ?? []).join(', ') || 'No research fields given'}
            </span>
          </span>
        </span>
      ),
    },
    {
      key: 'papers',
      heading: 'Review progress',
      cell: (row) => {
        const planned = draft.filter((item) => item.reviewerUserId === row.userId).length;
        return (
          <span className={work.load}>
            <span>
              {row.assigned} assigned, {row.submitted} in
              {planned > 0 ? <b> · +{planned} draft</b> : null}
            </span>
            {row.assigned > 0 ? (
              <progress aria-label="Reviews submitted" value={row.submitted} max={row.assigned} />
            ) : null}
          </span>
        );
      },
    },
    {
      key: 'state',
      heading: 'Status',
      cell: (row) =>
        row.overdue > 0 ? (
          <Badge tone="danger">{row.overdue} overdue</Badge>
        ) : row.dueSoon > 0 ? (
          <Badge tone="late">{row.dueSoon} due in 3 days</Badge>
        ) : row.allSubmitted ? (
          <Badge tone="good">All submitted</Badge>
        ) : row.assigned === 0 ? (
          <Badge>No papers</Badge>
        ) : (
          <Badge>In progress</Badge>
        ),
    },
    { key: 'details', heading: '', cell: () => <RowAction label="View" /> },
  ];

  return (
    <div className={work.page}>
      <PageHeader
        title="Reviews"
        lead={
          summary
            ? `${summary.overdueReviews} ${summary.overdueReviews === 1 ? 'review' : 'reviews'} overdue on ${summary.overduePapers} ${summary.overduePapers === 1 ? 'paper' : 'papers'}. Each paper needs ${minimum} ${minimum === 1 ? 'review' : 'reviews'}.`
            : undefined
        }
      >
        <Button kind="main" onClick={() => void download()}>
          <Glyph name="Submissions" />
          Export as CSV
        </Button>
      </PageHeader>

      <div className={work.tabs}>
        <ViewSwitch
          label="View"
          options={[
            { key: 'papers', label: 'By paper' },
            { key: 'reviewers', label: 'By reviewer' },
          ]}
          current={view}
          onChange={(next) => {
            setTyped('');
            go({ view: next === 'papers' ? null : next, queue: null, paper: null, reviewer: null });
          }}
        />
      </div>
      <SummaryCards key={view} cards={cards} loading={loaded.state === 'loading'} />

      {note ? <Message tone={note.tone}>{note.text}</Message> : null}
      {refused.length > 0 ? (
        <Message tone="attention">
          Not assigned, and still in your draft:
          <ul className={flow.list}>
            {refused.map((reason) => (
              <li key={reason}>{reason}</li>
            ))}
          </ul>
        </Message>
      ) : null}

      <div className={work.filters}>
        {view === 'papers' ? (
          <QueueChips
            label="Show papers"
            options={(Object.keys(PAPER_QUEUES) as PaperQueue[]).map((key) => ({
              key,
              label: PAPER_QUEUES[key].label,
              count: rows.filter(PAPER_QUEUES[key].has).length,
            }))}
            current={paperQueue}
            onChange={(next) => go({ queue: next === 'ALL' ? null : next, paper: null })}
          />
        ) : (
          <QueueChips
            label="Show reviewers"
            options={(Object.keys(REVIEWER_QUEUES) as ReviewerQueue[]).map((key) => ({
              key,
              label: REVIEWER_QUEUES[key].label,
              count: reviewers.filter(REVIEWER_QUEUES[key].has).length,
            }))}
            current={reviewerQueue}
            onChange={(next) => go({ queue: next === 'ALL' ? null : next, reviewer: null })}
          />
        )}
        <div className={work.tools}>
          <ListSearch
            label={
              view === 'papers' ? 'Search by title or number' : 'Search by name or research field'
            }
            value={typed}
            onChange={setTyped}
          />
          {view === 'papers' && tracks.length > 1 ? (
            <SelectField
              label="Track"
              value={track}
              onChange={(event) => setTrack(event.target.value)}
            >
              <option value="">All tracks</option>
              {tracks.map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </SelectField>
          ) : null}
          {view === 'reviewers' ? (
            <SelectField
              label="Order"
              value={sort}
              onChange={(event) => setSort(event.target.value as typeof sort)}
            >
              <option value="attention">Needs attention first</option>
              <option value="load">Most papers first</option>
              <option value="name">By name</option>
            </SelectField>
          ) : null}
        </div>
      </div>

      <div className={styles.split}>
        <div className={work.list}>
          {view === 'papers' && rows.length > 0 ? <Legend /> : null}
          {view === 'papers' ? (
            <DataList
              caption="Papers and their reviews"
              columns={paperColumns}
              rows={shownPapers}
              rowKey={(row) => row.paperId}
              selectedKey={openPaper}
              onSelect={(row) => go({ paper: row.paperId === openPaper ? null : row.paperId })}
              loading={loaded.state === 'loading'}
              empty={
                rows.length === 0 ? (
                  <EmptyState
                    illustration="noReviews"
                    title="No papers to review yet"
                    text="Papers appear here once authors have submitted them."
                  />
                ) : (
                  <EmptyState
                    illustration={wanted ? 'noResults' : 'allDone'}
                    title={wanted ? 'No papers match' : 'Nothing in this queue'}
                    text={
                      wanted
                        ? 'Try part of the title or the paper number.'
                        : 'No paper needs this right now.'
                    }
                  />
                )
              }
            />
          ) : (
            <DataList
              caption="Reviewers and their papers"
              columns={reviewerColumns}
              rows={shownReviewers}
              rowKey={(row) => row.userId}
              selectedKey={openReviewer}
              onSelect={(row) => go({ reviewer: row.userId === openReviewer ? null : row.userId })}
              loading={loaded.state === 'loading'}
              empty={
                reviewers.length === 0 ? (
                  <EmptyState
                    illustration="noReviewers"
                    title="No reviewers yet"
                    text="Invite reviewers under People. They appear here once they accept."
                  />
                ) : (
                  <EmptyState
                    illustration={wanted ? 'noResults' : 'allDone'}
                    title={wanted ? 'No reviewers match' : 'Nobody in this queue'}
                    text={
                      wanted ? 'Try a name or a research field.' : 'No reviewer is in this state.'
                    }
                  />
                )
              }
            />
          )}
        </div>

        {view === 'papers' && paper ? (
          <PaperPanel
            key={paper.paperId}
            conferenceId={conference.id}
            row={paper}
            minimum={minimum}
            draft={draft}
            timeZone={timeZone}
            onAdd={(item) => keep(addToDraft(draft, item))}
            onRemove={(item) => keep(removeFromDraft(draft, item))}
            onConfirm={() => {
              setProblem(null);
              setConfirming(true);
            }}
            onDone={done}
            onClose={() => go({ paper: null })}
          />
        ) : null}
        {view === 'reviewers' && person ? (
          <ReviewerPanel
            key={person.userId}
            conferenceId={conference.id}
            reviewer={person}
            rows={rows}
            minimum={minimum}
            draft={draft}
            timeZone={timeZone}
            onAdd={(item) => keep(addToDraft(draft, item))}
            onRemove={(item) => keep(removeFromDraft(draft, item))}
            onConfirm={() => {
              setProblem(null);
              setConfirming(true);
            }}
            onDone={done}
            onRemind={
              conference.modules.reminderDigests === true ? () => setReminding(person) : undefined
            }
            onClose={() => go({ reviewer: null })}
          />
        ) : null}
      </div>

      {draft.length > 0 ? (
        <div className={styles.draftBar} role="status">
          <span>
            <span className={flow.strong}>
              {draft.length} {draft.length === 1 ? 'assignment' : 'assignments'} in your draft.
            </span>{' '}
            Nothing is saved or emailed yet.
          </span>
          <div className={flow.row}>
            <Button
              kind="quiet"
              onClick={() => {
                keep([]);
                setRefused([]);
              }}
            >
              Empty the draft
            </Button>
            <Button
              kind="main"
              onClick={() => {
                setProblem(null);
                setConfirming(true);
              }}
            >
              Review and confirm
            </Button>
          </div>
        </div>
      ) : null}

      {confirming ? (
        <ConfirmDraft
          draft={draft}
          rows={rows}
          reviewers={reviewers}
          minimum={minimum}
          busy={busy}
          problem={problem}
          onDate={(item, day) =>
            keep(
              draft.map((existing) =>
                draftKey(existing) === draftKey(item)
                  ? { ...existing, dueAt: day ? end(day) : undefined }
                  : existing,
              ),
            )
          }
          onRemove={(item) => keep(removeFromDraft(draft, item))}
          onConfirm={() => void confirm()}
          onClose={() => setConfirming(false)}
        />
      ) : null}

      {reminding ? (
        <Reminder
          conferenceId={conference.id}
          reviewer={reminding}
          onClose={() => setReminding(null)}
          onSent={(result) => {
            setReminding(null);
            done(result);
          }}
        />
      ) : null}

      <p className={flow.small}>
        Dates are shown in {timeZone ?? 'your own time zone'}. Today is{' '}
        {formatDay(new Date().toISOString(), timeZone)}.
      </p>
    </div>
  );
}
