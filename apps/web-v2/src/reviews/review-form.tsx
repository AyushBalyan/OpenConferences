'use client';

import { Recovery } from '@/components/recovery';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { z } from 'zod';
import {
  reviewFormProblems,
  type rebuttalSchema,
  type reviewFormSchema,
} from '@openconferences/schemas';
import {
  Badge,
  Button,
  ButtonLink,
  Message,
  PageHeader,
  SectionCard,
  SelectField,
  TextArea,
  Loading,
} from '@/components';
import { api, ApiProblem, expectStatus, PAGE_SIZE, problemText } from '@/lib/browser-api';
import {
  RECOMMENDATIONS,
  answersOf,
  dueIn,
  sameAnswers,
  type Answers,
  type Recommendation,
  type Review,
} from '@/lib/reviewing';
import { formatDay } from '@/lib/submit-link';
import { useConference } from '@/shell/conference-shell';
import work from '@/running/work-list.module.css';
import ui from '@/flow/participant.module.css';
import { FormProgress } from '@/flow/progress';
import { Glyph } from '@/components/glyph';
import flow from '@/flow/flow.module.css';
import styles from './reviews.module.css';

type Form = z.infer<typeof reviewFormSchema>;
type Rebuttal = z.infer<typeof rebuttalSchema>;

const SAVE_AFTER_MS = 800;
const COMMENT_MAX = 20_000;

type Saved = 'idle' | 'unsaved' | 'saving' | 'saved' | 'failed' | 'conflict';

interface Loaded {
  review: Review;
  form: Form;
  /** When the review is due, from the reviewer's list. */
  dueAt: string | null;
  rebuttal: Rebuttal | null;
}

/** One criterion: a row of numbers to pick from. */
function Scale({
  name,
  label,
  min,
  max,
  required,
  value,
  disabled,
  onChange,
}: {
  name: string;
  label: string;
  min: number;
  max: number;
  required: boolean;
  value: number | null;
  disabled: boolean;
  onChange: (value: number) => void;
}) {
  const points = Array.from({ length: max - min + 1 }, (_, index) => min + index);
  return (
    <fieldset className={styles.scale}>
      <legend>
        {label}
        {required ? '' : ' (optional)'}
      </legend>
      {points.map((point) => (
        <label key={point} data-selected={value === point}>
          <input
            type="radio"
            name={name}
            value={point}
            aria-label={
              point === min
                ? `${point}, lowest`
                : point === max
                  ? `${point}, highest`
                  : String(point)
            }
            checked={value === point}
            disabled={disabled}
            onChange={() => onChange(point)}
          />
          {point}
        </label>
      ))}
      <small>
        {min} lowest · {max} highest
      </small>
    </fieldset>
  );
}

/**
 * The review form for one assigned paper. It is drawn from the conference's
 * own review form, saves itself as the reviewer types, and says what is still
 * missing before it can be sent.
 */
export function ReviewForm({
  conferenceId,
  assignmentId,
}: {
  conferenceId: string;
  assignmentId: string;
}) {
  const conference = useConference();
  const timeZone = conference.timeZone ?? null;
  const responseOn = conference.modules.authorResponse;
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [answers, setAnswers] = useState<Answers | null>(null);
  const [saved, setSaved] = useState<Saved>('idle');
  const [locked, setLocked] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [note, setNote] = useState<{ tone: 'good' | 'danger'; text: string } | null>(null);
  const [opening, setOpening] = useState(false);

  // What the server holds: its version of the review, and the answers it was last sent.
  const version = useRef(0);
  const stored = useRef<Answers | null>(null);
  const latest = useRef<Answers | null>(null);
  const saving = useRef<Promise<boolean> | null>(null);

  const load = useCallback(async () => {
    const params = { conferenceId, assignmentId };
    try {
      const review = expectStatus(
        await api.review.getAssignmentReview({ params }),
        200,
        "We couldn't find this review.",
      );
      const form = expectStatus(
        await api.review.getReviewForm({ params: { conferenceId } }),
        200,
        "We couldn't load the review form.",
      );
      // The date is kept with the assignment, which only the list returns.
      let dueAt: string | null = null;
      const mine = await api.review.listMyAssignments({
        params: { conferenceId },
        query: { limit: PAGE_SIZE },
      });
      if (mine.status === 200)
        dueAt = mine.body.data.find((item) => item.id === assignmentId)?.dueAt ?? null;
      let rebuttal: Rebuttal | null = null;
      if (responseOn) {
        const answer = await api.review.getRebuttal({
          params: { conferenceId, paperId: review.paperId },
          query: { roundId: review.roundId },
        });
        if (answer.status === 200) rebuttal = answer.body;
      }
      version.current = review.version;
      stored.current = answersOf(review);
      latest.current = answersOf(review);
      setAnswers(answersOf(review));
      setLoaded({ review, form, dueAt, rebuttal });
      setSaved('idle');
      setLocked(
        review.canEdit === false
          ? 'This round is closed or you no longer have permission to edit this review.'
          : null,
      );
      setProblem(null);
    } catch (error) {
      setProblem(problemText(error, "We couldn't open this review."));
    }
  }, [conferenceId, assignmentId, responseOn]);

  useEffect(() => {
    void load();
  }, [load]);

  /** Sends what has been typed. Saves follow one another, never overlap. */
  const save = useCallback(async (): Promise<boolean> => {
    if (saving.current) return saving.current;
    const toSend = latest.current;
    if (!toSend || !stored.current) return false;
    if (sameAnswers(toSend, stored.current)) {
      setSaved('saved');
      return true;
    }
    setNote(null);
    const run = (async () => {
      setSaved('saving');
      try {
        const review = expectStatus(
          await api.review.saveAssignmentReview({
            params: { conferenceId, assignmentId },
            body: {
              scores: toSend.scores,
              recommendation: toSend.recommendation,
              confidence: toSend.confidence,
              commentsToAuthors: toSend.commentsToAuthors.trim() ? toSend.commentsToAuthors : null,
              commentsToChairs: toSend.commentsToChairs.trim() ? toSend.commentsToChairs : null,
              version: version.current,
            },
          }),
          200,
          "We couldn't save your review.",
        );
        version.current = review.version;
        stored.current = toSend;
        setLoaded((before) => (before ? { ...before, review } : before));
        setSaved(latest.current && sameAnswers(latest.current, toSend) ? 'saved' : 'unsaved');
        return true;
      } catch (error) {
        const code = error instanceof ApiProblem ? error.code : undefined;
        if (code === 'REVIEW_VERSION_CONFLICT') {
          setSaved('conflict');
          setLocked(
            'This review was changed somewhere else, perhaps in another tab. Reload to see the newest version.',
          );
        } else if (code === 'REVIEW_PHASE_LOCKED') {
          setSaved('failed');
          setLocked('This review closed before your changes could be saved.');
        } else {
          setSaved('failed');
          setNote({ tone: 'danger', text: problemText(error, "We couldn't save your review.") });
        }
        return false;
      }
    })();
    saving.current = run;
    const ok = await run;
    saving.current = null;
    return ok;
  }, [conferenceId, assignmentId]);

  // Saved a moment after the typing stops.
  useEffect(() => {
    if (locked || saved !== 'unsaved' || saving.current) return;
    const timer = window.setTimeout(() => void save(), SAVE_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, [answers, locked, save, saved]);

  useEffect(() => {
    if (saved !== 'failed' || locked) return;
    const retry = () => void save();
    window.addEventListener('online', retry);
    return () => window.removeEventListener('online', retry);
  }, [locked, saved, save]);

  const dirty = ['unsaved', 'saving', 'failed', 'conflict'].includes(saved);
  useEffect(() => {
    if (!dirty) return;
    const ask = (event: BeforeUnloadEvent) => event.preventDefault();
    const checkLink = (event: MouseEvent) => {
      if (
        event.defaultPrevented ||
        event.button ||
        event.metaKey ||
        event.ctrlKey ||
        event.shiftKey ||
        event.altKey
      )
        return;
      const link = event.target instanceof Element ? event.target.closest('a[href]') : null;
      if (
        !(link instanceof HTMLAnchorElement) ||
        link.target === '_blank' ||
        link.hasAttribute('download')
      )
        return;
      if (link.pathname === location.pathname && link.search === location.search && link.hash)
        return;
      if (!window.confirm('Leave this review? Your unsaved changes will be lost.')) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    window.addEventListener('beforeunload', ask);
    document.addEventListener('click', checkLink, true);
    return () => {
      window.removeEventListener('beforeunload', ask);
      document.removeEventListener('click', checkLink, true);
    };
  }, [dirty]);

  if (!loaded || !answers) {
    if (problem) return <Message tone="danger">{problem}</Message>;
    return <Loading label="Opening the review" shape="page" count={4} />;
  }

  const { review, form, dueAt, rebuttal } = loaded;
  const definition = form.definition;
  const submitted = Boolean(review.submittedAt);
  const readOnly = locked !== null;
  const missing = reviewFormProblems(definition, {
    ...answers,
    commentsToAuthors: answers.commentsToAuthors || null,
    commentsToChairs: answers.commentsToChairs || null,
  });
  const commentsMissing =
    Number(definition.commentsToAuthors.required && !answers.commentsToAuthors.trim()) +
    Number(definition.commentsToChairs.required && !answers.commentsToChairs.trim());
  // After sending, there is something to send again only once an edit is saved privately.
  const nothingNew =
    submitted && !review.hasPendingEdit && saved !== 'unsaved' && saved !== 'saving';
  const due = !submitted ? dueIn(dueAt, new Date()) : null;

  const change = (patch: Partial<Answers>) => {
    const next = { ...answers, ...patch };
    latest.current = next;
    setSaved(saving.current ? 'saving' : 'unsaved');
    setAnswers(next);
    setNote(null);
  };

  const send = async () => {
    if (sending || readOnly || dirty) return;
    setNote(null);
    setSending(true);
    try {
      expectStatus(
        await api.review.submitAssignmentReview({
          params: { conferenceId, assignmentId },
          body: { version: version.current },
        }),
        200,
        "We couldn't send your review. Check it and try again.",
      );
      await load();
      setNote({
        tone: 'good',
        text: submitted
          ? 'Your changes are sent.'
          : 'Your review is sent. Thank you. You can still change it until the paper is decided.',
      });
    } catch (error) {
      if (error instanceof ApiProblem && error.code === 'REVIEW_VERSION_CONFLICT') {
        setLocked(
          'Another version was saved before you could send. Reload to check it before sending again.',
        );
        setSaved('conflict');
      } else if (error instanceof ApiProblem && error.code === 'REVIEW_PHASE_LOCKED') {
        setLocked('This round closed before you could send. Your answers are available below.');
      } else
        setNote({
          tone: 'danger',
          text: problemText(error, "We couldn't send your review. Check it and try again."),
        });
    }
    setSending(false);
  };

  const openPdf = async () => {
    if (!review.currentVersionId || opening) return;
    setOpening(true);
    try {
      const link = expectStatus(
        await api.submission.downloadVersion({
          params: { conferenceId, paperId: review.paperId, versionId: review.currentVersionId },
          query: { disposition: 'inline' },
        }),
        200,
        "We couldn't open the PDF.",
      );
      window.open(link.downloadUrl, '_blank', 'noopener');
    } catch (error) {
      setNote({ tone: 'danger', text: problemText(error, "We couldn't open the PDF.") });
    }
    setOpening(false);
  };

  const status =
    saved === 'saving'
      ? 'Saving…'
      : saved === 'unsaved'
        ? 'Not saved yet'
        : saved === 'failed'
          ? 'Not saved'
          : saved === 'conflict'
            ? 'Changed elsewhere'
            : submitted
              ? review.hasPendingEdit
                ? 'Changes saved, not sent'
                : 'Sent'
              : review.id
                ? 'Draft saved'
                : 'Not started';

  return (
    <div className={work.page + ' ' + ui.page + ' ' + styles.review}>
      <PageHeader
        title={review.paperTitle ?? 'Review'}
        lead={[
          review.submissionNumber,
          review.roundNumber && review.roundNumber > 1
            ? `Review cycle ${review.roundNumber}`
            : null,
          dueAt ? `Review due ${formatDay(dueAt, timeZone)}` : null,
        ]
          .filter(Boolean)
          .join(' · ')}
      >
        <div className={flow.row}>
          {due && due.tone !== 'neutral' ? <Badge tone={due.tone}>{due.label}</Badge> : null}
          <span role="status">
            <Badge
              tone={
                saved === 'failed' || saved === 'conflict'
                  ? 'danger'
                  : status === 'Sent'
                    ? 'good'
                    : 'neutral'
              }
            >
              {status}
            </Badge>
          </span>
        </div>
      </PageHeader>

      {problem ? <Message tone="danger">{problem}</Message> : null}
      {locked ? (
        <Recovery
          title={saved === 'conflict' ? 'A newer version is available' : 'Read-only review'}
          tone="attention"
          icon="Reviews"
          action={
            saved === 'conflict' ? (
              <Button
                kind="second"
                onClick={() => {
                  if (window.confirm('Discard your unsaved edits and load the newest review?'))
                    void load();
                }}
              >
                Reload the review
              </Button>
            ) : null
          }
        >
          {locked} {dirty ? 'Copy any unsaved comments before leaving.' : null}
        </Recovery>
      ) : saved === 'failed' ? (
        <Recovery
          title="Your edits are still in this tab"
          tone="attention"
          action={
            <Button kind="second" onClick={() => void save()}>
              Retry save
            </Button>
          }
        >
          Keep this tab open. We’ll retry when you reconnect, or you can save again now.
        </Recovery>
      ) : submitted && (review.hasPendingEdit || dirty) ? (
        <Recovery icon="Reviews" title="Private changes" tone="attention">
          The committee still sees your last submission. Send your changes to replace it.
        </Recovery>
      ) : submitted ? (
        <Recovery icon="Decisions" title="Review submitted" tone="good">
          You can edit this version while the review is open. Send any changes separately.
        </Recovery>
      ) : (
        <Recovery icon="Reviews" title="Private draft">
          Your answers save automatically. The committee receives them when you send the review.
        </Recovery>
      )}

      <div className={styles.columns}>
        <div className={styles.form}>
          <SectionCard id="review-scores" title="Scores">
            <div className={flow.stack}>
              {definition.criteria.map((criterion) => (
                <Scale
                  key={criterion.key}
                  name={`score-${criterion.key}`}
                  label={criterion.label}
                  min={criterion.min}
                  max={criterion.max}
                  required={criterion.required}
                  value={answers.scores[criterion.key] ?? null}
                  disabled={readOnly || sending}
                  onChange={(value) =>
                    change({ scores: { ...answers.scores, [criterion.key]: value } })
                  }
                />
              ))}
              <div className={flow.fields}>
                <SelectField
                  label={`Your recommendation${definition.recommendation.required ? '' : ' (optional)'}`}
                  value={answers.recommendation ?? ''}
                  disabled={readOnly || sending}
                  onChange={(event) =>
                    change({
                      recommendation: (event.target.value || null) as Recommendation | null,
                    })
                  }
                >
                  <option value="">Choose one</option>
                  {RECOMMENDATIONS.map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </SelectField>
                <SelectField
                  label={`How sure you are${definition.confidence.required ? '' : ' (optional)'}`}
                  hint={`${definition.confidence.min} is a guess, ${definition.confidence.max} is expert knowledge of the topic.`}
                  value={answers.confidence === null ? '' : String(answers.confidence)}
                  disabled={readOnly || sending}
                  onChange={(event) =>
                    change({ confidence: event.target.value ? Number(event.target.value) : null })
                  }
                >
                  <option value="">Choose one</option>
                  {Array.from(
                    { length: definition.confidence.max - definition.confidence.min + 1 },
                    (_, index) => definition.confidence.min + index,
                  ).map((point) => (
                    <option key={point} value={point}>
                      {point}
                    </option>
                  ))}
                </SelectField>
              </div>
            </div>
          </SectionCard>

          <SectionCard id="review-comments" title="Comments">
            <div className={flow.stack}>
              <TextArea
                label={`For the authors${definition.commentsToAuthors.required ? '' : ' (optional)'}`}
                hint="The authors read this once reviews are shared with them. Your name is not shown."
                rows={10}
                maxLength={COMMENT_MAX}
                readOnly={readOnly || sending}
                value={answers.commentsToAuthors}
                onChange={(event) => change({ commentsToAuthors: event.target.value })}
              />
              <div className={styles.privateNote}>
                <TextArea
                  label={`For the people deciding${definition.commentsToChairs.required ? '' : ' (optional)'}`}
                  hint="Only the people running reviews read this. The authors never see it."
                  rows={5}
                  maxLength={COMMENT_MAX}
                  readOnly={readOnly || sending}
                  value={answers.commentsToChairs}
                  onChange={(event) => change({ commentsToChairs: event.target.value })}
                />
              </div>
            </div>
          </SectionCard>
        </div>

        <div className={styles.aside}>
          {!readOnly ? (
            <FormProgress
              title="Review progress"
              steps={[
                {
                  label: 'Scores',
                  target: 'review-scores',
                  done: missing.length === commentsMissing,
                },
                { label: 'Comments', target: 'review-comments', done: commentsMissing === 0 },
              ]}
            />
          ) : null}
          <SectionCard title="The paper">
            <div className={flow.stack}>
              {review.paperAbstract ? <p className={styles.prose}>{review.paperAbstract}</p> : null}
              {review.paperKeywords && review.paperKeywords.length > 0 ? (
                <div className={ui.tags}>
                  {review.paperKeywords.map((word, i) => (
                    <span key={i}>{word}</span>
                  ))}
                </div>
              ) : null}
              <div>
                <Button
                  kind="second"
                  busy={opening}
                  disabled={!review.currentVersionId}
                  onClick={() => void openPdf()}
                >
                  <Glyph name="Submissions" size={16} /> Open the PDF
                </Button>
              </div>
            </div>
          </SectionCard>
          {review.revisionResponse ? (
            <SectionCard title="What the authors changed">
              <p className={styles.prose}>{review.revisionResponse}</p>
            </SectionCard>
          ) : null}
          {rebuttal ? (
            <SectionCard title="The authors' response">
              <p className={styles.prose}>{rebuttal.body}</p>
            </SectionCard>
          ) : null}
        </div>
      </div>

      {note ? <Message tone={note.tone}>{note.text}</Message> : null}

      {readOnly ? (
        <div>
          <ButtonLink kind="second" href={`/c/${conferenceId}/my-reviews`}>
            Back to my reviews
          </ButtonLink>
        </div>
      ) : (
        <div className={styles.bar} data-state={saved}>
          <div className={flow.grow}>
            {saved === 'failed' ? (
              <strong role="alert">Save your edits before sending.</strong>
            ) : missing.length > 0 ? (
              <>
                <span className={flow.strong}>Before you can send it</span>
                <ul className={styles.missing}>
                  {missing.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </>
            ) : (
              <span className={flow.text}>
                {dirty
                  ? 'Waiting for your edits to save…'
                  : nothingNew
                    ? 'Your review is sent. Change anything above to send a new version.'
                    : submitted
                      ? 'Your changes are saved for you only until you send them.'
                      : 'Everything needed is filled in.'}
              </span>
            )}
          </div>
          <div className={flow.row}>
            <ButtonLink kind="quiet" href={`/c/${conferenceId}/my-reviews`}>
              Back to my reviews
            </ButtonLink>
            {saved === 'failed' ? (
              <Button kind="main" onClick={() => void save()}>
                Save again
              </Button>
            ) : (
              <Button
                kind="main"
                busy={sending}
                disabled={dirty || missing.length > 0 || nothingNew}
                onClick={() => void send()}
              >
                {submitted ? 'Send the changes' : 'Send the review'}
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
