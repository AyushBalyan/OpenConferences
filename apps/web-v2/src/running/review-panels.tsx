'use client';

import { Initials } from './work-list';
import work from './work-list.module.css';
import { useState } from 'react';
import {
  Badge,
  Button,
  ButtonLink,
  Message,
  Modal,
  SelectField,
  SidePanel,
  TextArea,
  TextField,
  SheetHeading,
  Loading,
} from '@/components';
import { api, expectStatus, problemText } from '@/lib/browser-api';
import { formatDay } from '@/lib/submit-link';
import { useLoad } from '@/lib/use-load';
import {
  draftKey,
  isActive,
  isDeclined,
  standing,
  type Assignment,
  type DraftItem,
  type PaperRow,
  type ReviewerRow,
} from '@/lib/workspace';
import x from './exceptions.module.css';
import flow from '@/flow/flow.module.css';
import styles from './running.module.css';

type Note = { tone: 'good' | 'danger' | 'attention'; text: string } | null;

/** The end of a chosen day, as the API wants a date. */
function endOfDay(day: string): string {
  return new Date(`${day}T23:59:59`).toISOString();
}

interface Target {
  assignment: Assignment;
  paperId: string;
  paperTitle: string;
}

/**
 * Remind, Extend deadline, Replace and Release for one unfinished review. The
 * same four words, and the same steps, wherever a review is shown. Release and
 * Replace open a modal and always ask for a reason; Extend stays in the panel.
 */
export function ReviewActions({
  conferenceId,
  target,
  timeZone,
  onDone,
}: {
  conferenceId: string;
  target: Target;
  timeZone: string | null;
  onDone: (note: Note) => void;
}) {
  const { assignment, paperId, paperTitle } = target;
  const [mode, setMode] = useState<'none' | 'extend' | 'release' | 'replace'>('none');
  const [reason, setReason] = useState('');
  const [day, setDay] = useState('');
  const [replacement, setReplacement] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  // Who could take the paper over, asked for only when Replace is opened.
  const candidates = useLoad(async () => {
    if (mode !== 'replace') return [];
    const answer = expectStatus(
      await api.review.listReviewerCandidates({ params: { conferenceId, paperId } }),
      200,
      "We couldn't load the reviewers.",
    );
    return answer.data.filter((person) => !person.blocked);
  }, [conferenceId, paperId, mode === 'replace']);

  const close = () => {
    setMode('none');
    setReason('');
    setDay('');
    setReplacement('');
    setProblem(null);
  };

  const act = async (
    action: 'REMIND' | 'EXTEND' | 'REPLACE' | 'RELEASE',
    extra: { reason?: string; dueAt?: string; reviewerUserId?: string },
    done: string,
  ) => {
    if (busy) return;
    setProblem(null);
    setBusy(true);
    try {
      const answer = expectStatus(
        await api.review.interveneAssignment({
          params: { conferenceId, assignmentId: assignment.id },
          body: { action, version: assignment.version, ...extra },
        }),
        200,
        "We couldn't do that. Reload and try again.",
      );
      close();
      onDone(
        answer.notificationWarning
          ? { tone: 'attention', text: `${done} ${answer.notificationWarning}` }
          : { tone: 'good', text: done },
      );
    } catch (error) {
      const text = problemText(error, "We couldn't do that. Reload and try again.");
      if (mode === 'none') onDone({ tone: 'danger', text });
      else setProblem(text);
    }
    setBusy(false);
  };

  const who = assignment.reviewerName;
  return (
    <>
      <div className={styles.actions}>
        <Button
          kind="quiet"
          busy={busy && mode === 'none'}
          onClick={() => void act('REMIND', {}, `A reminder is on its way to ${who}.`)}
        >
          Remind
        </Button>
        <Button kind="quiet" onClick={() => setMode(mode === 'extend' ? 'none' : 'extend')}>
          Extend deadline
        </Button>
        <Button kind="quiet" onClick={() => setMode('replace')}>
          Replace
        </Button>
        <Button kind="quiet" onClick={() => setMode('release')}>
          Release
        </Button>
      </div>

      {mode === 'extend' ? (
        <div className={flow.box}>
          <TextField
            label={`New date for ${who}`}
            hint={`Now due ${formatDay(assignment.dueAt, timeZone)}. Choose a later day.`}
            type="date"
            value={day}
            onChange={(event) => setDay(event.target.value)}
          />
          <TextField
            label="Why"
            hint="Kept in the paper's history."
            maxLength={1000}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
          {problem ? <Message tone="danger">{problem}</Message> : null}
          <div className={flow.row}>
            <Button
              kind="second"
              busy={busy}
              disabled={!day || !reason.trim()}
              onClick={() =>
                void act(
                  'EXTEND',
                  { dueAt: endOfDay(day), reason: reason.trim() },
                  `${who} now has until ${formatDay(endOfDay(day), timeZone)}.`,
                )
              }
            >
              Save the new date
            </Button>
            <Button kind="quiet" onClick={close}>
              Cancel
            </Button>
          </div>
        </div>
      ) : null}

      <Modal
        open={mode === 'release'}
        warning
        kicker="Release a reviewer"
        title={`Take ${who} off this paper?`}
        onClose={close}
        actions={
          <>
            <Button kind="second" onClick={close}>
              Keep the reviewer
            </Button>
            <Button
              kind="danger"
              busy={busy}
              disabled={!reason.trim()}
              onClick={() =>
                void act('RELEASE', { reason: reason.trim() }, `${who} is released from the paper.`)
              }
            >
              Release {who}
            </Button>
          </>
        }
      >
        <p className={flow.text}>
          “{paperTitle}” will have one reviewer fewer and may need another. {who} is told by email
          {assignment.reviewProgress === 'DRAFT'
            ? ', and the draft they saved is kept but not used'
            : ''}
          . If someone else should review it instead, use Replace.
        </p>
        <TextArea
          label="Why are you releasing them?"
          hint="Kept in the paper's history. The reviewer does not see it."
          rows={3}
          maxLength={1000}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
        />
        {problem ? <Message tone="danger">{problem}</Message> : null}
      </Modal>

      <Modal
        open={mode === 'replace'}
        warning
        kicker="Replace a reviewer"
        title={`Give this paper to someone other than ${who}?`}
        onClose={close}
        actions={
          <>
            <Button kind="second" onClick={close}>
              Keep the reviewer
            </Button>
            <Button
              kind="danger"
              busy={busy}
              disabled={!reason.trim() || !replacement}
              onClick={() =>
                void act(
                  'REPLACE',
                  { reason: reason.trim(), reviewerUserId: replacement },
                  `${who} is replaced on the paper.`,
                )
              }
            >
              Replace {who}
            </Button>
          </>
        }
      >
        <p className={flow.text}>
          {who} is taken off “{paperTitle}” and told by email. The new reviewer is emailed the
          paper, with the same date.
        </p>
        {candidates.state === 'failed' ? (
          <Message tone="danger">{candidates.problem}</Message>
        ) : (
          <SelectField
            label="New reviewer"
            hint="People who are free to take this paper, best match first."
            value={replacement}
            onChange={(event) => setReplacement(event.target.value)}
          >
            <option value="">
              {candidates.state === 'loading' ? 'Loading…' : 'Choose a reviewer'}
            </option>
            {(candidates.data ?? []).map((person) => (
              <option key={person.userId} value={person.userId}>
                {person.name} ({person.outstanding} outstanding
                {person.matchedFields.length > 0
                  ? `, matches ${person.matchedFields.join(', ')}`
                  : ''}
                )
              </option>
            ))}
          </SelectField>
        )}
        <TextArea
          label="Why are you replacing them?"
          hint="Kept in the paper's history. Neither reviewer sees it."
          rows={3}
          maxLength={1000}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
        />
        {problem ? <Message tone="danger">{problem}</Message> : null}
      </Modal>
    </>
  );
}

/** One reviewer on a paper: name, how they stand, the date, and the actions if unfinished. */
function ReviewLine({
  conferenceId,
  target,
  canAct,
  label,
  timeZone,
  onDone,
}: {
  conferenceId: string;
  target: Target;
  canAct: boolean;
  /** What to call the line: the reviewer in a paper's panel, the paper in a reviewer's. */
  label: string;
  timeZone: string | null;
  onDone: (note: Note) => void;
}) {
  const { assignment } = target;
  const state = standing(assignment, new Date());
  const unfinished = isActive(assignment) && assignment.reviewProgress !== 'SUBMITTED';
  return (
    <li className={styles.line}>
      <div className={flow.row}>
        <span className={flow.strong}>{label}</span>
        <Badge tone={state.tone}>{state.label}</Badge>
        {unfinished ? (
          <span className={flow.small}>Due {formatDay(assignment.dueAt, timeZone)}</span>
        ) : null}
      </div>
      {isDeclined(assignment) && assignment.declineReason ? (
        <p className={flow.small}>They wrote: “{assignment.declineReason}”</p>
      ) : null}
      {unfinished && canAct ? (
        <ReviewActions
          conferenceId={conferenceId}
          target={target}
          timeZone={timeZone}
          onDone={onDone}
        />
      ) : null}
    </li>
  );
}

const HISTORY_WORDS: Record<string, string> = {
  ASSIGNED: 'assigned',
  PUT_BACK: 'put back on the paper',
  RELEASED: 'released',
  REPLACED: 'replaced',
  EXTENDED: 'given more time',
  REMINDED: 'reminded',
  DECLINED: 'declined the paper',
};

function History({
  conferenceId,
  paperId,
  timeZone,
}: {
  conferenceId: string;
  paperId: string;
  timeZone: string | null;
}) {
  const [open, setOpen] = useState(false);
  const loaded = useLoad(async () => {
    if (!open) return [];
    return expectStatus(
      await api.review.listAssignmentHistory({ params: { conferenceId, paperId } }),
      200,
      "We couldn't load the history.",
    ).data;
  }, [conferenceId, paperId, open]);
  return (
    <details className={styles.history} onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>History of this paper&apos;s reviewers</summary>
      {loaded.state === 'failed' ? (
        <Message tone="danger">
          {loaded.problem}{' '}
          <Button kind="quiet" onClick={loaded.reload}>
            Try again
          </Button>
        </Message>
      ) : null}
      {loaded.state === 'loading' ? <Loading label="Loading the history" shape="lines" /> : null}
      {loaded.state === 'ready' && open && loaded.data.length === 0 ? (
        <p className={flow.small}>Nothing has happened yet.</p>
      ) : null}
      <ul className={x.history}>
        {(loaded.data ?? []).map((entry) => (
          <li key={entry.id}>
            <time dateTime={entry.at}>{formatDay(entry.at, timeZone)}</time>
            <span>
              <strong>{entry.reviewerName ?? 'A reviewer'}</strong>
              {entry.action === 'DECLINED' ? ' ' : ' was '}

              {HISTORY_WORDS[entry.action] ?? entry.action.toLowerCase()}
              {entry.actorName && entry.action !== 'DECLINED' ? ` by ${entry.actorName}` : ''}
              {entry.detail ? ` (${entry.detail})` : ''}
            </span>
          </li>
        ))}
      </ul>
    </details>
  );
}

/** A paper's panel: who is on it, what can be done, and who could be added. */
export function PaperPanel({
  conferenceId,
  row,
  minimum,
  draft,
  timeZone,
  onAdd,
  onRemove,
  onConfirm,
  onDone,
  onClose,
}: {
  conferenceId: string;
  row: PaperRow;
  minimum: number;
  draft: ReadonlyArray<DraftItem>;
  timeZone: string | null;
  onAdd: (item: DraftItem) => void;
  onRemove: (item: Pick<DraftItem, 'paperId' | 'reviewerUserId'>) => void;
  /** Opens the one confirmation for the whole draft. */
  onConfirm: () => void;
  onDone: (note: Note) => void;
  onClose: () => void;
}) {
  const [sharing, setSharing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [wanted, setWanted] = useState('');
  const active = row.assignments.filter(isActive);
  const gone = row.assignments.filter((assignment) => !isActive(assignment));
  const inDraft = draft.filter((item) => item.paperId === row.paperId);

  const candidates = useLoad(
    async () =>
      row.canIntervene || row.assignments.length === 0
        ? expectStatus(
            await api.review.listReviewerCandidates({
              params: { conferenceId, paperId: row.paperId },
            }),
            200,
            "We couldn't load the reviewers.",
          ).data
        : [],
    // Who may be added changes whenever anyone on the paper is added, released or replaced.
    [
      conferenceId,
      row.paperId,
      row.assignments.map((assignment) => `${assignment.id}:${assignment.status}`).join(),
      row.canIntervene,
    ],
  );

  const share = async () => {
    if (busy || !row.cycleId || row.cycleVersion === null) return;
    setProblem(null);
    setBusy(true);
    try {
      const answer = expectStatus(
        await api.review.releaseReviews({
          params: { conferenceId, paperId: row.paperId, cycleId: row.cycleId },
          body: { version: row.cycleVersion },
        }),
        200,
        "We couldn't share the reviews. Reload and try again.",
      );
      setSharing(false);
      onDone({
        tone: 'good',
        text: `${answer.releasedCount} ${answer.releasedCount === 1 ? 'review is' : 'reviews are'} now shared with the authors.`,
      });
    } catch (error) {
      setProblem(problemText(error, "We couldn't share the reviews. Reload and try again."));
    }
    setBusy(false);
  };

  const open = row.paperStatus === 'SUBMITTED' || row.paperStatus === 'UNDER_REVIEW';
  const everyone = (candidates.data ?? []).filter((person) => person.blocked?.code !== 'ON_PAPER');
  const found = everyone.filter((person) =>
    matchesWords(wanted, [person.name, person.email, ...person.researchFields]),
  );
  return (
    <SidePanel
      kicker={row.submissionNumber ?? undefined}
      title={row.paperTitle}
      footer={draft.length > 0 ? <DraftFoot draft={draft} onConfirm={onConfirm} /> : undefined}
      onClose={onClose}
    >
      <div className={flow.stack}>
        <div className={flow.row}>
          <Badge tone={active.length >= minimum ? 'good' : 'late'}>
            {active.length} of the {minimum} {minimum === 1 ? 'reviewer' : 'reviewers'} it needs
          </Badge>
          {row.submittedReviewCount > 0 ? (
            <Badge>
              {row.submittedReviewCount} {row.submittedReviewCount === 1 ? 'review' : 'reviews'} in
            </Badge>
          ) : null}
        </div>
        <p className={flow.small}>
          {row.trackName}
          {row.paperKeywords && row.paperKeywords.length > 0
            ? ` · ${row.paperKeywords.join(', ')}`
            : ''}
        </p>

        {active.length + gone.length > 0 ? (
          <SheetHeading>Reviewers on this paper</SheetHeading>
        ) : null}
        {active.length + gone.length > 0 ? (
          <ul className={styles.lines}>
            {[...active, ...gone.filter(isDeclined)].map((assignment) => (
              <ReviewLine
                key={assignment.id}
                conferenceId={conferenceId}
                target={{ assignment, paperId: row.paperId, paperTitle: row.paperTitle }}
                canAct={row.canIntervene}
                label={assignment.reviewerName}
                timeZone={timeZone}
                onDone={onDone}
              />
            ))}
          </ul>
        ) : null}

        {inDraft.length > 0 ? (
          <div className={work.plan}>
            <span className={flow.strong}>In your draft for this paper</span>
            {inDraft.map((item) => (
              <div key={draftKey(item)} className={flow.spread}>
                <span>{item.reviewerName}</span>
                <Button kind="quiet" onClick={() => onRemove(item)}>
                  Take out of the draft
                </Button>
              </div>
            ))}
          </div>
        ) : null}

        {open && (row.canIntervene || row.assignments.length === 0) ? (
          <div className={flow.stack}>
            <SheetHeading>Add a reviewer</SheetHeading>
            {candidates.state === 'failed' ? (
              <Message tone="danger">{candidates.problem}</Message>
            ) : null}
            {candidates.state === 'loading' ? (
              <Loading label="Loading the reviewers" shape="lines" count={6} />
            ) : null}
            {candidates.state === 'ready' && candidates.data.length === 0 ? (
              <p className={flow.small}>
                This conference has no reviewers yet. Invite some under People.
              </p>
            ) : null}
            {everyone.length > 0 ? (
              <TextField
                label="Find a reviewer"
                hint="By name, email or what they work on."
                type="search"
                value={wanted}
                onChange={(event) => setWanted(event.target.value)}
              />
            ) : null}
            {wanted.trim() ? (
              <p className={flow.small} role="status">
                {found.length === 0
                  ? `No reviewer matches “${wanted.trim()}”.`
                  : `${found.length} of ${everyone.length} reviewers.`}
              </p>
            ) : null}
            <ul className={styles.lines}>
              {found.map((person) => {
                const drafted = inDraft.some((item) => item.reviewerUserId === person.userId);
                const planned = draft.filter(
                  (item) => item.reviewerUserId === person.userId,
                ).length;
                return (
                  <li key={person.userId} className={work.candidate} data-drafted={drafted}>
                    <div className={work.offer}>
                      <Initials name={person.name} />
                      <div>
                        <span className={flow.strong}>{person.name}</span>
                        <span className={styles.load}>{person.email}</span>
                        <span className={styles.load}>
                          {person.assigned} {person.assigned === 1 ? 'paper' : 'papers'},{' '}
                          {person.outstanding} outstanding
                          {person.overdue > 0 ? `, ${person.overdue} overdue` : ''}
                          {planned > 0 ? ` · +${planned} in draft` : ''}
                        </span>
                        {person.researchFields.length > 0 ? (
                          <div className={flow.row}>
                            {person.researchFields.map((field) => (
                              <Badge
                                key={field}
                                tone={person.matchedFields.includes(field) ? 'good' : 'neutral'}
                              >
                                {field}
                              </Badge>
                            ))}
                          </div>
                        ) : null}
                        {person.blocked ? (
                          <span className={work.blocked}>{person.blocked.message}</span>
                        ) : person.wasReleased ? (
                          <span className={flow.small}>
                            Was on this paper before and was taken off.
                          </span>
                        ) : null}
                      </div>
                      {person.blocked ? null : drafted ? (
                        <Badge tone="attention">In your draft</Badge>
                      ) : (
                        <Button
                          kind="main"
                          onClick={() =>
                            onAdd({
                              paperId: row.paperId,
                              paperTitle: row.paperTitle,
                              submissionNumber: row.submissionNumber ?? null,
                              reviewerUserId: person.userId,
                              reviewerName: person.name,
                            })
                          }
                        >
                          Add to draft
                        </Button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        ) : null}

        <div className={flow.row}>
          <ButtonLink kind="second" href={`/c/${conferenceId}/papers/${row.paperId}`}>
            Open the paper page
          </ButtonLink>
          {row.canReleaseReviews ? (
            <Button kind="second" onClick={() => setSharing(true)}>
              Share reviews with authors
            </Button>
          ) : null}
        </div>
        <History conferenceId={conferenceId} paperId={row.paperId} timeZone={timeZone} />
      </div>

      <Modal
        open={sharing}
        kicker="This cannot be undone"
        title="Share the reviews with the authors?"
        onClose={() => {
          if (!busy) setSharing(false);
        }}
        actions={
          <>
            <Button kind="second" disabled={busy} onClick={() => setSharing(false)}>
              Not yet
            </Button>
            <Button kind="main" busy={busy} onClick={() => void share()}>
              Share the reviews
            </Button>
          </>
        }
      >
        <div className={x.summary}>
          <div>
            <small>Visible to authors</small>
            <strong>All submitted reviews</strong>
            <small>Committee comments stay private. Decisions are sent separately.</small>
          </div>
        </div>
        <p className={flow.text}>
          The authors of “{row.paperTitle}” will be able to read every review that has been sent in,
          without the reviewers&apos; names, and are told by email. Reviewers can no longer be
          changed for this cycle.
        </p>
        {problem ? <Message tone="danger">{problem}</Message> : null}
      </Modal>
    </SidePanel>
  );
}

/** Whether every word typed is found somewhere in the texts, whatever the case. */
export function matchesWords(wanted: string, texts: ReadonlyArray<string>): boolean {
  const hay = texts.join(' ').toLowerCase();
  return wanted
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((word) => hay.includes(word));
}

/**
 * The draft, at the bottom of a sheet: how much is in it and the button that
 * confirms it, so the sheet need not be closed to assign.
 */
function DraftFoot({
  draft,
  onConfirm,
}: {
  draft: ReadonlyArray<DraftItem>;
  onConfirm: () => void;
}) {
  return (
    <>
      <span>
        <span className={flow.strong}>
          {draft.length} {draft.length === 1 ? 'assignment' : 'assignments'} in your draft
        </span>
        , across every paper. Nothing is saved yet.
      </span>
      <Button kind="main" onClick={onConfirm}>
        Review and assign
      </Button>
    </>
  );
}

/** A reviewer's panel: their fields and load, their outstanding papers, and papers to give them. */
export function ReviewerPanel({
  conferenceId,
  reviewer,
  rows,
  minimum,
  draft,
  timeZone,
  onAdd,
  onRemove,
  onConfirm,
  onDone,
  onRemind,
  onClose,
}: {
  conferenceId: string;
  reviewer: ReviewerRow;
  /** The papers of the conference, to offer the ones that still need a reviewer. */
  rows: ReadonlyArray<PaperRow>;
  minimum: number;
  draft: ReadonlyArray<DraftItem>;
  timeZone: string | null;
  onAdd: (item: DraftItem) => void;
  onRemove: (item: Pick<DraftItem, 'paperId' | 'reviewerUserId'>) => void;
  /** Opens the one confirmation for the whole draft. */
  onConfirm: () => void;
  onDone: (note: Note) => void;
  /** Opens the reminder flow, which sends one email listing their outstanding papers. */
  /** Absent when one email for several papers is switched off for this conference. */
  onRemind?: () => void;
  onClose: () => void;
}) {
  const [assigning, setAssigning] = useState(false);
  const [wanted, setWanted] = useState('');
  const outstanding = reviewer.assignments.filter(
    (assignment) => assignment.workState === 'NOT_STARTED' || assignment.workState === 'DRAFT',
  );
  const held = new Set(reviewer.assignments.map((assignment) => assignment.paperId));
  const offered = rows.filter(
    (row) =>
      row.isCurrentCycle &&
      row.needsReviewers &&
      !held.has(row.paperId) &&
      row.assignments.filter(isActive).length < minimum,
  );
  const inDraft = draft.filter((item) => item.reviewerUserId === reviewer.userId);
  const found = offered.filter((row) =>
    matchesWords(wanted, [
      row.paperTitle,
      row.submissionNumber ?? '',
      ...(row.paperKeywords ?? []),
    ]),
  );

  return (
    <SidePanel
      kicker={reviewer.email}
      title={reviewer.name}
      footer={draft.length > 0 ? <DraftFoot draft={draft} onConfirm={onConfirm} /> : undefined}
      onClose={onClose}
    >
      <div className={flow.stack}>
        {reviewer.researchFields && reviewer.researchFields.length > 0 ? (
          <div className={flow.row}>
            {reviewer.researchFields.map((field) => (
              <Badge key={field}>{field}</Badge>
            ))}
          </div>
        ) : (
          <p className={flow.small}>They have not said what they work on.</p>
        )}
        <dl className={work.workload}>
          {[
            ['Assigned', reviewer.assigned],
            ['Submitted', reviewer.submitted],
            ['Outstanding', reviewer.remaining],
            ['Overdue', reviewer.overdue],
          ].map(([label, value]) => (
            <div key={label} className={flow.fact}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>

        {outstanding.length > 0 ? (
          <>
            <SheetHeading>Outstanding papers</SheetHeading>
            <ul className={styles.lines}>
              {outstanding.map((assignment) => (
                <ReviewLine
                  key={assignment.id}
                  conferenceId={conferenceId}
                  target={{
                    assignment,
                    paperId: assignment.paperId,
                    paperTitle: assignment.paperTitle,
                  }}
                  canAct={assignment.canIntervene}
                  label={assignment.paperTitle}
                  timeZone={timeZone}
                  onDone={onDone}
                />
              ))}
            </ul>
          </>
        ) : (
          <p className={flow.text}>Nothing is outstanding.</p>
        )}

        {inDraft.length > 0 ? (
          <div className={work.plan}>
            <span className={flow.strong}>In your draft for this reviewer</span>
            {inDraft.map((item) => (
              <div key={draftKey(item)} className={flow.spread}>
                <span>{item.paperTitle}</span>
                <Button kind="quiet" onClick={() => onRemove(item)}>
                  Take out of the draft
                </Button>
              </div>
            ))}
          </div>
        ) : null}

        <div className={flow.row}>
          {outstanding.length > 0 && onRemind ? (
            <Button kind="second" onClick={onRemind}>
              Send reminder
            </Button>
          ) : null}
          <Button
            kind="main"
            aria-expanded={assigning}
            onClick={() => setAssigning((value) => !value)}
          >
            {assigning ? 'Hide papers' : 'Assign papers'}
          </Button>
        </div>

        {assigning ? (
          <div className={flow.stack}>
            <SheetHeading>Papers that need a reviewer</SheetHeading>
            {offered.length === 0 ? (
              <p className={flow.small}>
                Every paper has the reviewers it needs, or this reviewer already holds it.
              </p>
            ) : (
              <TextField
                label="Find a paper"
                hint="By title, number or keyword."
                type="search"
                value={wanted}
                onChange={(event) => setWanted(event.target.value)}
              />
            )}
            {wanted.trim() ? (
              <p className={flow.small} role="status">
                {found.length === 0
                  ? `No paper matches “${wanted.trim()}”.`
                  : `${found.length} of ${offered.length} papers.`}
              </p>
            ) : null}
            <ul className={styles.lines}>
              {found.map((row) => {
                const drafted = inDraft.some((item) => item.paperId === row.paperId);
                const planned = draft.filter((item) => item.paperId === row.paperId).length;
                return (
                  <li key={row.paperId} className={work.candidate} data-drafted={drafted}>
                    <div className={work.offer}>
                      <div>
                        <span className={flow.strong}>{row.paperTitle}</span>
                        <span className={styles.load}>
                          {row.assignments.filter(isActive).length} of {minimum} reviewers
                          {planned > 0 ? ` · +${planned} in draft` : ''}
                        </span>
                        {row.paperKeywords && row.paperKeywords.length > 0 ? (
                          <span className={flow.small}>{row.paperKeywords.join(', ')}</span>
                        ) : null}
                      </div>
                      {drafted ? (
                        <Badge tone="attention">In your draft</Badge>
                      ) : (
                        <Button
                          kind="main"
                          onClick={() =>
                            onAdd({
                              paperId: row.paperId,
                              paperTitle: row.paperTitle,
                              submissionNumber: row.submissionNumber ?? null,
                              reviewerUserId: reviewer.userId,
                              reviewerName: reviewer.name,
                            })
                          }
                        >
                          Add to draft
                        </Button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
            <p className={flow.small}>
              A conflict of interest is checked when the draft is confirmed; a paper they may not
              review is refused then, with the reason.
            </p>
          </div>
        ) : null}
      </div>
    </SidePanel>
  );
}
