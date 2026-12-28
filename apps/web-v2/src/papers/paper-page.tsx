'use client';

import { useRouter } from 'next/navigation';
import { Fragment, useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import type { z } from 'zod';
import type { decisionSchema, rebuttalSchema, reviewSchema } from '@openconferences/schemas';
import {
  Badge,
  Button,
  ButtonLink,
  FileDrop,
  Message,
  Modal,
  PageHeader,
  ProgressBar,
  SectionCard,
  TextArea,
  type BadgeTone,
  Loading,
} from '@/components';
import { api, ApiProblem, expectStatus, PAGE_SIZE, problemText } from '@/lib/browser-api';
import {
  isAccepted,
  isWithdrawn,
  nextStepFor,
  revisionPending,
  stepsFor,
  type StageFacts,
} from '@/lib/paper-stage';
import type { Registration } from '@/lib/registration';
import { megabytes, pdfProblem, type Paper } from '@/lib/submission';
import { Glyph } from '@/components/glyph';
import { formatDeadline, formatDay } from '@/lib/submit-link';
import { uploadPaperPdf } from '@/lib/upload';
import { useLoad } from '@/lib/use-load';
import { useConference } from '@/shell/conference-shell';
import { RUNS_REVIEWS, type Role } from '@/shell/nav';
import { useMe } from '@/shell/session';
import { AuthorContacts } from '@/papers/author-contacts';
import flow from '@/flow/flow.module.css';
import { PaperTrack } from './paper-track';
import { RegistrationSection } from './registration';
import styles from './papers.module.css';
import work from '@/running/work-list.module.css';
import ui from '@/flow/participant.module.css';

type Decision = z.infer<typeof decisionSchema>;
type Review = z.infer<typeof reviewSchema>;
type Rebuttal = z.infer<typeof rebuttalSchema>;
type Version = NonNullable<Paper['currentVersion']>;

const SAVE_AFTER_MS = 800;
const RESPONSE_MAX = 50_000;
const NOTE_MAX = 10_000;

export const STATUS: Record<Paper['status'], { label: string; tone: BadgeTone }> = {
  DRAFT: { label: 'Draft', tone: 'neutral' },
  SUBMITTED: { label: 'Submitted', tone: 'action' },
  UNDER_REVIEW: { label: 'In review', tone: 'action' },
  DECISION_MADE: { label: 'Decided', tone: 'good' },
  CAMERA_READY: { label: 'Final version in', tone: 'good' },
  WITHDRAWN: { label: 'Withdrawn', tone: 'late' },
  WITHDRAWN_NONPAYMENT: { label: 'Withdrawn', tone: 'late' },
};

const RECOMMENDATION_WORDS: Record<string, string> = {
  STRONG_ACCEPT: 'Strong accept',
  ACCEPT: 'Accept',
  WEAK_ACCEPT: 'Weak accept',
  BORDERLINE: 'Borderline',
  WEAK_REJECT: 'Weak reject',
  REJECT: 'Reject',
  STRONG_REJECT: 'Strong reject',
};

const OUTCOME: Record<Decision['outcome'], { label: string; tone: BadgeTone; text: string }> = {
  ACCEPT: { label: 'Accepted', tone: 'good', text: 'Your paper is accepted.' },
  REJECT: { label: 'Not accepted', tone: 'late', text: 'Your paper was not accepted.' },
  MINOR_REVISION: {
    label: 'Minor revision',
    tone: 'attention',
    text: 'The decision asks for small changes before the paper can be accepted.',
  },
  MAJOR_REVISION: {
    label: 'Major revision',
    tone: 'attention',
    text: 'The decision asks for substantial changes, after which the paper is reviewed again.',
  },
};

function scanOf(version: Version | null | undefined) {
  return version?.fileAsset?.scanStatus ?? null;
}

/** Everything the page shows, loaded together and reloaded after each change. */
interface Loaded {
  paper: Paper;
  decision: Decision | null;
  reviews: Review[];
  rebuttal: Rebuttal | null;
  /** False when the response cannot be read by this person, such as a co-author who is not corresponding. */
  rebuttalReadable: boolean;
  /** The paper's registration, when the conference takes registrations and has opened one. */
  registration: Registration | null;
}

function usePaperPage(
  conferenceId: string,
  paperId: string,
  responseOn: boolean,
  registrationOn: boolean,
) {
  const router = useRouter();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const load = useCallback(async () => {
    const params = { conferenceId, paperId };
    try {
      const paper = expectStatus(
        await api.submission.getPaper({ params }),
        200,
        "We couldn't find this paper.",
      );
      if (paper.status === 'DRAFT') {
        router.replace(`/c/${conferenceId}/submit?paper=${paper.id}`);
        return;
      }
      // "Not found" means no decision has been sent to the authors yet.
      const decided = await api.review.getPaperDecision({ params, query: {} });
      const decision = decided.status === 200 ? decided.body : null;

      const reviews: Review[] = [];
      let cursor: string | undefined;
      for (let page = 0; page < 20; page += 1) {
        const listed = await api.review.listPaperReviews({
          params,
          query: { limit: PAGE_SIZE, ...(cursor ? { cursor } : {}) },
        });
        if (listed.status !== 200) break;
        reviews.push(...listed.body.data);
        if (!listed.body.nextCursor) break;
        cursor = listed.body.nextCursor;
      }

      let rebuttal: Rebuttal | null = null;
      let rebuttalReadable = true;
      if (responseOn && paper.latestCycleId) {
        const answer = await api.review.getRebuttal({
          params,
          query: { roundId: paper.latestCycleId },
        });
        if (answer.status === 200) rebuttal = answer.body;
        else if (answer.status === 403) rebuttalReadable = false;
      }
      // "Not found" means the conference has not opened registration for this paper.
      let registration: Registration | null = null;
      if (registrationOn && decision?.outcome === 'ACCEPT') {
        const answer = await api.billing.getRegistration({ params });
        if (answer.status === 200) registration = answer.body;
      }
      setLoaded({ paper, decision, reviews, rebuttal, rebuttalReadable, registration });
      setProblem(null);
    } catch (error) {
      setProblem(problemText(error, "We couldn't open this paper."));
    }
  }, [conferenceId, paperId, responseOn, registrationOn, router]);

  useEffect(() => {
    void load();
  }, [load]);

  // An uploaded file is checked for viruses; look again until the check is done.
  const paper = loaded?.paper;
  const checking = [
    paper?.latestVersion,
    paper?.currentVersion,
    paper?.revisionVersion,
    paper?.cameraReadyVersion,
  ].some((version) => scanOf(version) === 'PENDING_SCAN');
  useEffect(() => {
    if (!checking) return;
    const timer = window.setInterval(() => {
      if (!document.hidden) void load();
    }, 3000);
    return () => window.clearInterval(timer);
  }, [checking, load]);

  const trackChanged = (change: Pick<Paper, 'version' | 'trackId'>) => {
    setLoaded((current) =>
      current && current.paper.id === paperId && current.paper.version < change.version
        ? { ...current, paper: { ...current.paper, ...change } }
        : current,
    );
  };
  return { loaded, problem, reload: load, trackChanged };
}

function useOpenPdf(conferenceId: string, paperId: string) {
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const open = async (versionId: string) => {
    if (busy) return;
    setBusy(versionId);
    setProblem(null);
    try {
      const link = expectStatus(
        await api.submission.downloadVersion({
          params: { conferenceId, paperId, versionId },
          query: { disposition: 'inline' },
        }),
        200,
        "We couldn't open the PDF.",
      );
      window.open(link.downloadUrl, '_blank', 'noopener');
    } catch (error) {
      setProblem(problemText(error, "We couldn't open the PDF."));
    }
    setBusy(null);
  };
  return { open, busy, problem };
}

/** One uploaded file: its name, the state of its check, and a button to open it. */
function FileLine({
  version,
  conferenceId,
  paperId,
}: {
  version: Version;
  conferenceId: string;
  paperId: string;
}) {
  const pdf = useOpenPdf(conferenceId, paperId);
  const file = version.fileAsset;
  const scan = scanOf(version);
  return (
    <>
      <div className={flow.file}>
        <p className={flow.fileName}>{file?.originalFilename ?? 'PDF'}</p>
        <span className={flow.small}>
          {file ? megabytes(Number(file.sizeBytes)) : ''}
          {scan === 'PENDING_SCAN' ? ' · Being checked…' : ''}
        </span>
        {scan === 'CLEAN' ? (
          <Button
            kind="quiet"
            busy={pdf.busy === version.id}
            onClick={() => void pdf.open(version.id)}
          >
            Open the PDF
          </Button>
        ) : null}
      </div>
      {scan === 'INFECTED' ? (
        <Message tone="danger">
          This file did not pass the virus check and was not accepted. Upload a different PDF.
        </Message>
      ) : null}
      {pdf.problem ? <Message tone="danger">{pdf.problem}</Message> : null}
    </>
  );
}

/** Choosing a PDF and sending it, with its progress. Used for a revision and for the final version. */
function PdfUpload({
  label,
  button,
  disabled,
  why,
  onUpload,
}: {
  label: string;
  button: string;
  disabled?: boolean;
  /** Said beside the button when it cannot be pressed yet. */
  why?: string;
  onUpload: (file: File, onProgress: (done: number) => void) => Promise<void>;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [round, setRound] = useState(0);

  const send = async () => {
    if (!file || progress !== null) return;
    setProblem(null);
    setProgress(0);
    try {
      await onUpload(file, setProgress);
      setFile(null);
      setRound((value) => value + 1);
    } catch (error) {
      setProblem(
        problemText(error, "The upload didn't finish. Check your connection and try again."),
      );
    }
    setProgress(null);
  };

  return (
    <div className={flow.stack}>
      {progress !== null ? (
        <div className={styles.uploading} role="status">
          <Glyph name="Submit a paper" />
          {file?.name} · {progress === 1 ? 'Finishing upload…' : Math.round(progress * 100) + '%'}
        </div>
      ) : (
        <FileDrop
          key={round}
          label={file?.name ?? label}
          hint={
            problem && file
              ? 'Retry with this file or choose a different PDF.'
              : 'PDF only, up to 50 MB.'
          }
          accept="application/pdf,.pdf"
          onFile={(chosen) => {
            const refused = pdfProblem(chosen);
            setProblem(refused);
            setFile(refused ? null : chosen);
          }}
        />
      )}
      {progress !== null ? <ProgressBar label="Uploading" value={progress} /> : null}
      {problem ? <Message tone="danger">{problem}</Message> : null}
      <div className={flow.row}>
        <Button
          kind="main"
          busy={progress !== null}
          disabled={!file || disabled}
          onClick={() => void send()}
        >
          {problem && file ? 'Retry upload' : button}
        </Button>
        {!file ? (
          <span className={flow.small}>Choose a PDF first.</span>
        ) : disabled && why ? (
          <span className={flow.small}>{why}</span>
        ) : null}
      </div>
    </div>
  );
}

function DecisionSection({ decision, timeZone }: { decision: Decision; timeZone: string | null }) {
  const outcome = OUTCOME[decision.outcome];
  return (
    <SectionCard id="decision" title="Decision">
      <div className={flow.row}>
        <Badge tone={outcome.tone}>{outcome.label}</Badge>
        <span className={flow.small}>
          Sent {formatDay(decision.notifiedAt ?? decision.createdAt, timeZone)}
        </span>
      </div>
      <p className={flow.text}>{outcome.text}</p>
      {decision.rationale?.trim() ? (
        <div className={flow.box}>
          <span className={flow.strong}>From the organisers</span>
          <p className={styles.prose}>{decision.rationale}</p>
        </div>
      ) : null}
    </SectionCard>
  );
}

function RevisionSection({
  paper,
  decision,
  facts,
  timeZone,
  reload,
}: {
  paper: Paper;
  decision: Decision;
  facts: StageFacts;
  timeZone: string | null;
  reload: () => Promise<void>;
}) {
  const { conferenceId, id: paperId } = paper;
  const params = { conferenceId, paperId };
  const pending = revisionPending(facts);
  const late = paper.revisionDueAt ? new Date(paper.revisionDueAt) < facts.now : false;
  // The revision that answers this decision, if one has been uploaded.
  const sent =
    paper.revisionVersion && paper.revisionVersion.createdAt >= decision.createdAt
      ? paper.revisionVersion
      : null;
  const draft = useLoad(
    async () =>
      pending && !late
        ? expectStatus(
            await api.submission.getRevisionNoteDraft({ params: { conferenceId, paperId } }),
            200,
            'We couldn’t load your revision note.',
          ).note
        : '',
    [pending, late, conferenceId, paperId],
  );
  const [edit, setEdit] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const [sending, setSending] = useState(false);
  const note = edit ?? draft.data ?? '';
  const checking = scanOf(sent) === 'PENDING_SCAN';
  const dirty = note !== (saved ?? draft.data);
  // Serialise writes. If typing continues, only acknowledge the snapshot sent.
  useEffect(() => {
    if (!pending || late || saving || failed || !dirty || draft.state !== 'ready') return;
    const timer = window.setTimeout(async () => {
      setSaving(true);
      try {
        expectStatus(
          await api.submission.saveRevisionNoteDraft({
            params: { conferenceId, paperId },
            body: { note },
          }),
          200,
          'We couldn’t save your note.',
        );
        setSaved(note);
      } catch {
        setFailed(true);
      } finally {
        setSaving(false);
      }
    }, SAVE_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, [conferenceId, paperId, note, dirty, draft.state, saving, failed, pending, late]);

  if (!pending) {
    return (
      <SectionCard id="revision" title="Your revision">
        <p className={flow.text}>
          {sent
            ? `You sent your revised paper on ${formatDay(sent.createdAt, timeZone)}. It is being reviewed again.`
            : 'The revision is no longer open.'}
        </p>
        {sent ? (
          <FileLine version={sent} conferenceId={paper.conferenceId} paperId={paper.id} />
        ) : null}
        {sent?.note ? (
          <div className={flow.box}>
            <span className={flow.strong}>What you said changed</span>
            <p className={styles.prose}>{sent.note}</p>
          </div>
        ) : null}
      </SectionCard>
    );
  }

  return (
    <SectionCard id="revision" title="Your revision">
      <p className={flow.text}>
        {paper.revisionDueAt
          ? `Upload your revised paper by ${formatDeadline(paper.revisionDueAt, timeZone)}.`
          : 'Upload your revised paper.'}{' '}
        The reviewers read your note together with the new PDF.
      </p>
      {late ? (
        <Message tone="danger">
          The date for your revision has passed. Write to the organisers if you still want to send
          one.
        </Message>
      ) : (
        <>
          {sent ? (
            <FileLine version={sent} conferenceId={paper.conferenceId} paperId={paper.id} />
          ) : null}
          {checking ? (
            <Message tone="attention">
              Checking the revised PDF. This page will update automatically.
            </Message>
          ) : draft.state === 'loading' ? (
            <Loading label="Loading your revision note" shape="lines" count={2} />
          ) : draft.state === 'failed' ? (
            <Message tone="danger">
              {draft.problem} <Button onClick={draft.reload}>Try again</Button>
            </Message>
          ) : (
            <>
              <div className={styles.task}>
                <span>1</span>Explain the changes
                <Button kind="quiet" onClick={() => visitSection('decision')}>
                  Read decision <Glyph name="Arrow" size={16} />
                </Button>
              </div>
              <TextArea
                label="What changed"
                hint="Describe how you addressed each point. Include page or section numbers."
                rows={6}
                maxLength={NOTE_MAX}
                value={note}
                readOnly={sending}
                onChange={(event) => {
                  setEdit(event.target.value);
                  setFailed(false);
                }}
              />
              <div className={styles.save} role="status">
                {failed ? (
                  <Message tone="danger">
                    We couldn’t save your note. Keep this page open.{' '}
                    <Button onClick={() => setFailed(false)}>Retry save</Button>
                  </Message>
                ) : saving || dirty ? (
                  'Saving…'
                ) : note.trim() ? (
                  'Saved. You can leave and come back.'
                ) : (
                  'Your note saves automatically.'
                )}
                <small>{note.length.toLocaleString()} / 10,000</small>
              </div>
              <div className={styles.task}>
                <span>2</span>Attach your revised paper
              </div>
              <PdfUpload
                label="Drop your revised PDF here, or choose it"
                button="Send the revised paper"
                disabled={!note.trim() || saving || dirty || failed}
                why={!note.trim() ? 'Write what changed first.' : 'Save your note before sending.'}
                onUpload={async (file, onProgress) => {
                  setSending(true);
                  try {
                    await uploadPaperPdf({ ...params, kind: 'REVISION', file, note, onProgress });
                    await reload();
                  } finally {
                    setSending(false);
                  }
                }}
              />
            </>
          )}
        </>
      )}
    </SectionCard>
  );
}

function FinalVersionSection({
  paper,
  dueAt,
  now,
  timeZone,
  reload,
}: {
  paper: Paper;
  dueAt: string | null;
  now: Date;
  timeZone: string | null;
  reload: () => Promise<void>;
}) {
  const params = { conferenceId: paper.conferenceId, paperId: paper.id };
  const current = paper.cameraReadyVersion ?? null;
  const late = dueAt ? new Date(dueAt) < now : false;
  const day = formatDeadline(dueAt, timeZone);
  return (
    <SectionCard id="final-version" title="Final version">
      <p className={flow.text}>
        {current && scanOf(current) === 'CLEAN'
          ? 'Your final version is in. '
          : 'This is the version that will be published. '}
        {!dueAt
          ? 'The organisers have not set a date for it yet, so it cannot be uploaded.'
          : late
            ? `The date for it, ${day}, has passed.`
            : current
              ? `You can replace it until ${day}.`
              : `Upload it by ${day}.`}
      </p>
      {current && scanOf(current) === 'CLEAN' && !late && dueAt && (
        <div className={styles.uploading}>
          <Glyph name="My papers" />
          Choose a new PDF to replace this file. Earlier checked files stay in Paper versions.
        </div>
      )}
      {current ? (
        <FileLine version={current} conferenceId={paper.conferenceId} paperId={paper.id} />
      ) : null}
      {scanOf(current) === 'PENDING_SCAN' ? (
        <Message tone="attention">
          Checking the final PDF. This page will update automatically.
        </Message>
      ) : dueAt && !late ? (
        <PdfUpload
          label={
            current
              ? 'Drop a newer PDF here, or choose it'
              : 'Drop your final PDF here, or choose it'
          }
          button={current ? 'Replace the final version' : 'Upload the final version'}
          onUpload={async (file, onProgress) => {
            await uploadPaperPdf({ ...params, kind: 'CAMERA_READY', file, onProgress });
            await reload();
          }}
        />
      ) : null}
    </SectionCard>
  );
}

function responseKey(paperId: string, cycleId: string) {
  return `oc:response:${paperId}:${cycleId}`;
}

function ResponseSection({
  paper,
  rebuttal,
  readable,
  open,
  corresponding,
  dueAt,
  timeZone,
  reload,
}: {
  paper: Paper;
  rebuttal: Rebuttal | null;
  readable: boolean;
  open: boolean;
  corresponding: boolean;
  dueAt: string | null;
  timeZone: string | null;
  reload: () => Promise<void>;
}) {
  const key = responseKey(paper.id, paper.latestCycleId ?? '');
  const [body, setBody] = useState(rebuttal?.body ?? '');
  const [stored, setStored] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ tone: 'good' | 'danger'; text: string } | null>(null);

  // What was typed and not sent is kept on this device, so a closed tab does not lose it.
  useEffect(() => {
    try {
      const kept = window.localStorage.getItem(key);
      if (kept !== null && readable && corresponding && open) {
        setBody(kept);
        setStored(true);
      }
    } catch {
      // Storage can be unavailable; the form still works without it.
    }
  }, [key, readable, corresponding, open]);
  const type = (text: string) => {
    setBody(text);
    setNote(null);
    try {
      window.localStorage.setItem(key, text);
      setStored(true);
    } catch {
      setStored(false);
    }
  };

  const send = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setNote(null);
    setBusy(true);
    try {
      expectStatus(
        await api.review.submitRebuttal({
          params: { conferenceId: paper.conferenceId, paperId: paper.id },
          body: { body: body.trim(), ...(rebuttal ? { version: rebuttal.version } : {}) },
        }),
        200,
        "We couldn't send your response. Try again.",
      );
      try {
        window.localStorage.removeItem(key);
        setStored(null);
      } catch {
        setStored(false);
      }
      setBody(body.trim());
      await reload();
      setNote({
        tone: 'good',
        text: day
          ? `Your response is sent. You can change it until ${day}.`
          : 'Your response is sent.',
      });
    } catch (error) {
      setNote({
        tone: 'danger',
        text:
          error instanceof ApiProblem && error.code === 'REBUTTAL_VERSION_CONFLICT'
            ? 'A co-author changed the response while you were writing. Reload the page to see it.'
            : problemText(error, "We couldn't send your response. Try again."),
      });
    }
    setBusy(false);
  };

  const day = formatDeadline(dueAt, timeZone);
  const unsent = body.trim() !== (rebuttal?.body ?? '').trim();

  if (!readable) {
    return (
      <SectionCard id="response" title="Your response">
        <p className={flow.text}>
          Only the corresponding author can read and send the response to the reviews.
        </p>
      </SectionCard>
    );
  }

  if (!open || !corresponding) {
    return (
      <SectionCard id="response" title="Your response">
        <p className={flow.text}>
          {rebuttal?.submittedAt
            ? `Sent on ${formatDay(rebuttal.submittedAt, timeZone)}.`
            : open
              ? 'Only the corresponding author can send the response to the reviews.'
              : 'No response was sent.'}
        </p>
        {rebuttal ? <p className={styles.prose}>{rebuttal.body}</p> : null}
      </SectionCard>
    );
  }

  return (
    <SectionCard id="response" title="Your response">
      <p className={flow.text}>
        Answer the reviews below{day ? ` by ${day}` : ''}. The reviewers and the people deciding
        read it before the decision is made.
      </p>
      <div className={styles.task}>
        <Glyph name="Messages" />
        Author response
        <Button kind="quiet" onClick={() => visitSection('reviews')}>
          Read reviews <Glyph name="Arrow" size={16} />
        </Button>
      </div>
      <form className={flow.stack} onSubmit={send} noValidate>
        <TextArea
          label="Your response to the reviews"
          readOnly={busy}
          hint={
            stored === false
              ? 'Device storage is unavailable. Keep this tab open until you send.'
              : stored && unsent
                ? 'Draft saved on this device. Your changes have not been sent.'
                : rebuttal?.submittedAt
                  ? unsent
                    ? 'You have changes that are not sent yet. They are kept on this device.'
                    : `Sent on ${formatDay(rebuttal.submittedAt, timeZone)}. You can still change it.`
                  : 'What you type is kept on this device until you send it.'
          }
          rows={10}
          maxLength={RESPONSE_MAX}
          value={body}
          onChange={(event) => type(event.target.value)}
        />
        {note ? <Message tone={note.tone}>{note.text}</Message> : null}
        <div className={flow.spread}>
          <small>{body.length.toLocaleString()} / 50,000</small>
          <Button kind="main" type="submit" busy={busy} disabled={!body.trim() || !unsent}>
            {rebuttal ? 'Send the changed response' : 'Send your response'}
          </Button>
        </div>
      </form>
    </SectionCard>
  );
}

function ReviewsSection({
  reviews,
  latestCycleId,
  staff,
}: {
  reviews: Review[];
  latestCycleId: string | null;
  /** True for the people who run reviews: they see names, and whether each review is shared. */
  staff: boolean;
}) {
  // One group per review cycle, newest first.
  const cycles = new Map<string, { number: number; reviews: Review[] }>();
  for (const review of reviews) {
    const cycle = cycles.get(review.roundId) ?? { number: review.roundNumber ?? 1, reviews: [] };
    cycle.reviews.push(review);
    cycles.set(review.roundId, cycle);
  }
  const ordered = [...cycles.entries()].sort((a, b) => b[1].number - a[1].number);
  const many = ordered.length > 1;

  const list = (items: Review[]) =>
    items.map((review, index) => (
      <div key={review.id} className={flow.box}>
        <div className={flow.row}>
          <span className={flow.strong}>
            {staff && review.reviewerName
              ? `Review by ${review.reviewerName}`
              : `Review ${index + 1}`}
          </span>
          {review.recommendation ? (
            <Badge>{RECOMMENDATION_WORDS[review.recommendation] ?? review.recommendation}</Badge>
          ) : null}
          {staff ? (
            <Badge tone={review.visibility === 'HIDDEN' ? 'neutral' : 'good'}>
              {review.visibility === 'HIDDEN'
                ? 'Not shared with the authors'
                : 'Shared with the authors'}
            </Badge>
          ) : null}
        </div>
        <p className={styles.prose}>
          {review.commentsToAuthors?.trim() || 'This reviewer left no comments for the authors.'}
        </p>
        {staff && review.commentsToChairs?.trim() ? (
          <p className={flow.small}>For the people deciding: {review.commentsToChairs}</p>
        ) : null}
      </div>
    ));

  return (
    <SectionCard id="reviews" title="Reviews">
      <p className={flow.text}>
        {staff
          ? 'Every review that has been sent in, with its reviewer.'
          : 'What the reviewers wrote for you. Their names are not shown.'}
      </p>
      {ordered.map(([cycleId, cycle], index) =>
        index === 0 ? (
          <div key={cycleId} className={flow.stack}>
            {many ? (
              <span className={flow.strong}>
                Review cycle {cycle.number}
                {cycleId === latestCycleId ? ', the newest' : ''}
              </span>
            ) : null}
            {list(cycle.reviews)}
          </div>
        ) : (
          <details key={cycleId} className={styles.earlier}>
            <summary>
              Review cycle {cycle.number}: {cycle.reviews.length}{' '}
              {cycle.reviews.length === 1 ? 'review' : 'reviews'}
            </summary>
            <div className={flow.stack}>{list(cycle.reviews)}</div>
          </details>
        ),
      )}
    </SectionCard>
  );
}

function Withdraw({
  paper,
  staff,
  reload,
}: {
  paper: Paper;
  /** True when someone who runs reviews withdraws the paper for its authors. */
  staff: boolean;
  reload: () => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  // An author may withdraw until reviewing starts; after that the organisers do it.
  if (!staff && paper.status !== 'SUBMITTED') {
    return (
      <p className={flow.small}>
        To withdraw this paper now, write to the organisers of the conference.
      </p>
    );
  }

  const withdraw = async () => {
    if (busy || !reason.trim()) return;
    setProblem(null);
    setBusy(true);
    try {
      expectStatus(
        await api.submission.withdrawPaper({
          params: { conferenceId: paper.conferenceId, paperId: paper.id },
          body: { reason: reason.trim(), version: paper.version, confirm: 'WITHDRAW' },
        }),
        200,
        "We couldn't withdraw the paper. Try again.",
      );
      setOpen(false);
      await reload();
      if (!staff) visitSection('next-step');
    } catch (error) {
      setProblem(problemText(error, "We couldn't withdraw the paper. Try again."));
    }
    setBusy(false);
  };

  return (
    <div>
      <div className={styles.exit}>
        <div>
          <strong>Withdrawal</strong>
          <p>
            {staff
              ? 'Withdraw this paper on behalf of the authors.'
              : 'You can withdraw this submission before review begins.'}
          </p>
        </div>
        <Button kind="second" onClick={() => setOpen(true)}>
          Withdraw this paper
        </Button>
      </div>
      <Modal
        open={open}
        warning
        kicker="This cannot be undone"
        title="Withdraw this paper?"
        onClose={() => setOpen(false)}
        actions={
          <>
            <Button kind="second" onClick={() => setOpen(false)}>
              Keep the paper
            </Button>
            <Button
              kind="danger"
              busy={busy}
              disabled={!reason.trim()}
              onClick={() => void withdraw()}
            >
              Withdraw the paper
            </Button>
          </>
        }
      >
        <p className={flow.text}>
          {staff
            ? `“${paper.title}” is taken out of the conference. Its authors and the other organisers are told, unfinished reviews of it stop, and an unpaid registration is cancelled.`
            : `“${paper.title}” will not be reviewed, and its co-authors and the organisers are told. To take part again you would have to submit it as a new paper while submissions are open.`}
        </p>
        <TextArea
          label="Why are you withdrawing it?"
          hint={staff ? 'The authors see this.' : 'The organisers see this.'}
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

/** Who is reviewing the paper, for the people who run reviews. The work itself is done in Reviews. */
function ReviewersSection({
  conferenceId,
  paper,
  timeZone,
}: {
  conferenceId: string;
  paper: Paper;
  timeZone: string | null;
}) {
  const loaded = useLoad(async () => {
    const answer = expectStatus(
      await api.review.getCoordination({
        params: { conferenceId },
        query: { paperId: paper.id, currentOnly: 'true' },
      }),
      200,
      "We couldn't load the reviewers.",
    );
    return { row: answer.data[0] ?? null, minimum: answer.minimumReviews };
  }, [conferenceId, paper.id]);

  if (loaded.state !== 'ready' || !loaded.data.row)
    return (
      <SectionCard id="reviewers" title="Reviewers">
        {loaded.state === 'loading' ? (
          <Loading label="Loading reviewers" shape="lines" count={2} />
        ) : loaded.state === 'failed' ? (
          <Message tone="danger">
            {loaded.problem} <Button onClick={loaded.reload}>Try again</Button>
          </Message>
        ) : (
          <p className={flow.text}>No reviewer assignments to show.</p>
        )}
      </SectionCard>
    );
  const { row, minimum } = loaded.data;
  const active = row.assignments.filter((a) => a.status !== 'REPLACED' && a.status !== 'DECLINED');
  const declined = row.assignments.filter((a) => a.status === 'DECLINED' && a.declinedAt);
  return (
    <SectionCard id="reviewers" title="Reviewers">
      <p className={flow.text}>
        {active.length} of the {minimum} {minimum === 1 ? 'reviewer' : 'reviewers'} this paper
        needs.
        {row.submittedReviewCount > 0
          ? ` ${row.submittedReviewCount} of their reviews are in.`
          : ''}
      </p>
      {active.length + declined.length > 0 ? (
        <ul className={styles.people}>
          {[...active, ...declined].map((a) => (
            <li key={a.id}>
              <span className={flow.strong}>{a.reviewerName}</span>
              {a.status === 'DECLINED' ? (
                <Badge tone="late">Declined</Badge>
              ) : a.reviewProgress === 'SUBMITTED' ? (
                <Badge tone="good">Submitted</Badge>
              ) : a.overdue ? (
                <Badge tone="late">Overdue</Badge>
              ) : (
                <Badge>{a.reviewProgress === 'DRAFT' ? 'Draft saved' : 'Not started'}</Badge>
              )}
              <span className={flow.small}>
                {a.status === 'DECLINED'
                  ? (a.declineReason ?? '')
                  : a.reviewProgress === 'SUBMITTED'
                    ? ''
                    : `Due ${formatDay(a.dueAt, timeZone)}`}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      <div>
        <ButtonLink kind="second" href={`/c/${conferenceId}/reviews?paper=${paper.id}`}>
          Manage reviewers in Reviews
        </ButtonLink>
      </div>
    </SectionCard>
  );
}

function visitSection(id: string, smooth = true) {
  const target = document.getElementById(id);
  if (!target) return;
  if (smooth) window.history.replaceState(window.history.state, '', '#' + id);
  target.tabIndex = -1;
  target.focus({ preventScroll: true });
  target.scrollIntoView({
    behavior:
      smooth && !window.matchMedia('(prefers-reduced-motion: reduce)').matches
        ? 'smooth'
        : 'instant',
  });
}

const versionNames = {
  SUBMISSION: 'Submission',
  REVISION: 'Revision',
  CAMERA_READY: 'Final version',
  SUPPLEMENTARY: 'Supplement',
};

function Versions({ paper, timeZone }: { paper: Paper; timeZone: string | null }) {
  const pdf = useOpenPdf(paper.conferenceId, paper.id);
  const versions = paper.versionHistory ?? [];
  if (!versions.length) return null;
  return (
    <div className={styles.versions}>
      <h2>Paper versions</h2>
      {versions.map((v) => (
        <button
          type="button"
          key={v.id}
          disabled={!!pdf.busy}
          aria-busy={pdf.busy === v.id}
          onClick={() => void pdf.open(v.id)}
        >
          <span className={styles.pdf}>PDF</span>
          <span>
            <strong>
              {versionNames[v.kind]} · V{v.versionNumber}
            </strong>
            <small>{pdf.busy === v.id ? 'Opening…' : formatDay(v.createdAt, timeZone)}</small>
          </span>
          <Glyph name="Arrow" size={16} />
        </button>
      ))}
      {pdf.problem && <Message tone="danger">{pdf.problem}</Message>}
    </div>
  );
}

export function PaperPage({ conferenceId, paperId }: { conferenceId: string; paperId: string }) {
  const conference = useConference();
  const me = useMe();
  const modules = conference.modules;
  const { loaded, problem, reload, trackChanged } = usePaperPage(
    conferenceId,
    paperId,
    modules.authorResponse,
    modules.registration,
  );

  // A link from an email names the section it is about; go there once the page is drawn.
  const jumped = useRef(false);
  useEffect(() => {
    if (!loaded || jumped.current) return;
    jumped.current = true;
    const sectionName = new URLSearchParams(window.location.search).get('section');
    const target =
      window.location.hash.slice(1) ||
      (sectionName &&
      ['submission', 'registration', 'reviews', 'revision', 'decision'].includes(sectionName)
        ? sectionName
        : '');
    if (target === 'follow-up') {
      const section = document.getElementById('next-step')?.dataset.followUp;
      if (section) visitSection(section, false);
    } else if (target) visitSection(target, false);
  }, [loaded]);

  if (!loaded) {
    if (problem)
      return (
        <Message tone="danger">
          {problem} <Button onClick={() => void reload()}>Try again</Button>
        </Message>
      );
    return <Loading label="Opening your paper" shape="page" />;
  }

  const { paper, decision, reviews, rebuttal, rebuttalReadable, registration } = loaded;
  const timeZone = conference.timeZone ?? null;
  const now = new Date();
  const authors = [...(paper.authorships ?? [])].sort((a, b) => a.order - b.order);
  const mine = authors.find((author) => author.userId === me.id);
  const isAuthor = Boolean(mine) || paper.submittedById === me.id;
  const corresponding = Boolean(mine?.isCorresponding) || paper.submittedById === me.id;
  // Someone who runs reviews sees the paper as staff, unless it is their own:
  // an author is always an author of their own paper.
  const staff = !isAuthor && conference.myRoles.some((role) => RUNS_REVIEWS.includes(role as Role));
  const status = STATUS[paper.status];

  const newestReviewed = reviews.some((review) => review.roundId === paper.latestCycleId);
  const cycleDecided = decision !== null && decision.roundId === paper.latestCycleId;
  const responseDueAt = conference.rebuttalDueAt ?? null;
  const responseOpen =
    modules.authorResponse &&
    newestReviewed &&
    !cycleDecided &&
    !isWithdrawn(paper) &&
    !(responseDueAt && new Date(responseDueAt) < now);

  const facts: StageFacts = {
    status: paper.status,
    decision: decision ? { outcome: decision.outcome, roundId: decision.roundId } : null,
    latestCycleId: paper.latestCycleId ?? null,
    revisionDueAt: paper.revisionDueAt ?? null,
    finalVersionDueAt: conference.cameraReadyDueAt ?? null,
    finalVersionIn: scanOf(paper.cameraReadyVersion) === 'CLEAN',
    responseOpen: responseOpen && corresponding && rebuttalReadable,
    responseDueAt,
    registration: registration
      ? {
          status: registration.status,
          deadlineAt: registration.additionalGraceUntil ?? registration.deadlineAt,
        }
      : null,
    modules: {
      revisions: modules.revisions,
      finalVersions: modules.finalVersions,
      registration: modules.registration,
    },
    now,
  };
  const steps = stepsFor(facts);
  const next = nextStepFor(facts);
  const revisionAsked =
    decision?.outcome === 'MINOR_REVISION' || decision?.outcome === 'MAJOR_REVISION';
  const submission = paper.currentVersion ?? paper.latestVersion ?? null;

  const action = isAuthor ? next.action : null;
  const sections = [
    {
      id: 'reviewers',
      label: 'Reviewers',
      icon: 'People',
      content: staff ? (
        <ReviewersSection conferenceId={conferenceId} paper={paper} timeZone={timeZone} />
      ) : null,
    },
    {
      id: 'decision',
      label: 'Decision',
      icon: 'Decisions',
      content: decision ? <DecisionSection decision={decision} timeZone={timeZone} /> : null,
    },
    {
      id: 'revision',
      label: 'Your revision',
      icon: 'My papers',
      content:
        isAuthor && decision && revisionAsked && modules.revisions && !isWithdrawn(paper) ? (
          <RevisionSection
            paper={paper}
            decision={decision}
            facts={facts}
            timeZone={timeZone}
            reload={reload}
          />
        ) : null,
    },
    {
      id: 'response',
      label: 'Your response',
      icon: 'Messages',
      content:
        isAuthor && modules.authorResponse && (responseOpen || rebuttal || !rebuttalReadable) ? (
          <ResponseSection
            paper={paper}
            rebuttal={rebuttal}
            readable={rebuttalReadable}
            open={responseOpen}
            corresponding={corresponding}
            dueAt={responseDueAt}
            timeZone={timeZone}
            reload={reload}
          />
        ) : null,
    },
    {
      id: 'registration',
      label: 'Registration',
      icon: 'Registration',
      content:
        isAuthor &&
        modules.registration &&
        decision?.outcome === 'ACCEPT' &&
        !isWithdrawn(paper) ? (
          <RegistrationSection
            paper={paper}
            registration={registration}
            studentRate={modules.studentRate}
            conferenceName={conference.name}
            timeZone={timeZone}
            reload={reload}
          />
        ) : null,
    },
    {
      id: 'final-version',
      label: 'Final version',
      icon: 'Submit a paper',
      content:
        isAuthor && isAccepted(facts) && modules.finalVersions ? (
          <FinalVersionSection
            paper={paper}
            dueAt={conference.cameraReadyDueAt ?? null}
            now={now}
            timeZone={timeZone}
            reload={reload}
          />
        ) : null,
    },
    {
      id: 'reviews',
      label: 'Reviews',
      icon: 'Reviews',
      content:
        reviews.length > 0 ? (
          <ReviewsSection
            reviews={reviews}
            latestCycleId={paper.latestCycleId ?? null}
            staff={staff}
          />
        ) : null,
    },
    {
      id: 'submission',
      label: 'The submission',
      icon: 'Submissions',
      content: (
        <SectionCard id="submission" title="The submission">
          {staff &&
            modules.multipleTracks &&
            !isWithdrawn(paper) &&
            conference.status !== 'COMPLETED' &&
            conference.status !== 'ARCHIVED' && (
              <PaperTrack onChanged={trackChanged} key={paper.id} paper={paper} reload={reload} />
            )}
          <p className={styles.prose}>{paper.abstract}</p>
          {paper.keywords.length > 0 ? (
            <div className={ui.tags}>
              {paper.keywords.map((keyword, i) => (
                <span key={i}>{keyword}</span>
              ))}
            </div>
          ) : null}
          {submission ? (
            <FileLine version={submission} conferenceId={conferenceId} paperId={paperId} />
          ) : null}
        </SectionCard>
      ),
    },
  ].filter((item) => item.content !== null);
  // Stable keys keep unsaved fields mounted when the next task changes.
  const ordered = sections.sort(
    (a, b) => Number(b.id === action?.section) - Number(a.id === action?.section),
  );
  const followUp =
    paper.status === 'SUBMITTED'
      ? 'submission'
      : paper.status === 'CAMERA_READY' && ordered.some((item) => item.id === 'final-version')
        ? 'final-version'
        : paper.status === 'DECISION_MADE' && decision
          ? 'decision'
          : (action?.section ?? 'next-step');
  const back = staff ? 'submissions' : 'papers';
  return (
    <div className={work.page + ' ' + ui.page + ' ' + styles.detail}>
      <div className={flow.spread}>
        <ButtonLink kind="quiet" href={`/c/${conferenceId}/${back}`}>
          <Glyph name="Previous" size={16} />
          {staff ? 'Back to submissions' : 'Back to my papers'}
        </ButtonLink>
        <div className={flow.row}>
          {paper.submissionNumber && <Badge>{paper.submissionNumber}</Badge>}
          <Badge tone={status.tone}>{status.label}</Badge>
        </div>
      </div>
      <PageHeader
        title={paper.title}
        lead={staff ? undefined : authors.map((a) => a.fullName).join(', ')}
      />
      {problem && (
        <Message tone="danger">
          {problem} <Button onClick={() => void reload()}>Try again</Button>
        </Message>
      )}
      <div className={styles.layout}>
        <div className={styles.summary}>
          {staff && authors.length > 0 && (
            <SectionCard title="Authors">
              <AuthorContacts authors={authors} />
            </SectionCard>
          )}
          {isAuthor && (
            <section
              id="next-step"
              data-follow-up={followUp}
              className={styles.next}
              data-tone={next.tone}
              aria-label="Next step"
            >
              <div className={flow.grow}>
                <div className={styles.caption}>
                  <Glyph name={action ? 'Clock' : 'Decisions'} /> Next step
                </div>
                <h2 className={styles.nextTitle}>{next.title}</h2>
                <p className={styles.nextText}>{next.text}</p>
                {next.dueAt && (
                  <time dateTime={next.dueAt}>Due {formatDeadline(next.dueAt, timeZone)}</time>
                )}
              </div>
              {action && (
                <Button kind="main" onClick={() => visitSection(action.section)}>
                  {action.label}
                  <Glyph name="Arrow" />
                </Button>
              )}
            </section>
          )}
          {!isWithdrawn(paper) && (
            <ol className={styles.timeline} aria-label="Where this paper is">
              {steps.map((step, i) => (
                <li
                  key={step.key}
                  data-stage={step.state}
                  aria-current={step.state === 'now' ? 'step' : undefined}
                >
                  <span>
                    {step.state === 'done' ? <Glyph name="Decisions" size={19} /> : i + 1}
                  </span>
                  <div>
                    {step.label}
                    <small>
                      {step.key === 'submitted'
                        ? (formatDay(paper.submittedAt ?? null, timeZone) ?? 'Done')
                        : step.state === 'done'
                          ? 'Done'
                          : step.state === 'now'
                            ? 'Now'
                            : 'Later'}
                    </small>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </div>
        <div role="complementary" aria-label="Paper tools" className={styles.side}>
          {ordered.length > 1 && (
            <nav aria-label="Paper sections">
              {ordered.map((item) => (
                <a
                  key={item.id}
                  href={'#' + item.id}
                  data-task={item.id === action?.section}
                  onClick={(event) => {
                    if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
                      event.preventDefault();
                      visitSection(item.id);
                    }
                  }}
                >
                  <Glyph name={item.icon} />
                  {item.label}
                  {item.id === 'reviews' && <strong>{reviews.length}</strong>}
                  <Glyph name="Next" size={15} />
                </a>
              ))}
            </nav>
          )}
          <Versions paper={paper} timeZone={timeZone} />
        </div>
        <div className={ui.form + ' ' + styles.sections}>
          {ordered.map((item) => (
            <Fragment key={item.id}>{item.content}</Fragment>
          ))}
        </div>
      </div>
      {(isAuthor || staff) && !isWithdrawn(paper) && (
        <div className={styles.withdraw}>
          <Withdraw paper={paper} staff={staff} reload={reload} />
        </div>
      )}
    </div>
  );
}
