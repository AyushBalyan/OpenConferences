'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
  Badge,
  Button,
  ButtonLink,
  Illustration,
  Message,
  PageHeader,
  SectionCard,
  type BadgeTone,
} from '@/components';
import { api, expectStatus, problemText } from '@/lib/browser-api';
import { megabytes, pdfState, type Paper } from '@/lib/submission';
import { formatDay } from '@/lib/submit-link';
import flow from './flow.module.css';

interface Loaded {
  paper: Paper;
  conferenceName: string;
  timeZone: string | null;
  closes: string | null;
}

function usePaper(conferenceId: string, paperId: string) {
  const router = useRouter();
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const conferenceResult = await api.conferences.get({ params: { id: conferenceId } });
        if (conferenceResult.status === 401) {
          router.replace('/account/sign-in');
          return;
        }
        const conference = expectStatus(conferenceResult, 200, "We couldn't open this conference.");
        const paper = expectStatus(
          await api.submission.getPaper({ params: { conferenceId, paperId } }),
          200,
          "We couldn't find this paper.",
        );
        if (cancelled) return;
        if (paper.status === 'DRAFT') {
          router.replace(`/c/${conferenceId}/submit?paper=${paper.id}`);
          return;
        }
        setLoaded({
          paper,
          conferenceName: conference.name,
          timeZone: conference.timeZone ?? null,
          closes: formatDay(conference.cfpClosesAt ?? null, conference.timeZone ?? null),
        });
      } catch (error) {
        if (!cancelled) setProblem(problemText(error, "We couldn't open this paper."));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [conferenceId, paperId, router]);

  return { loaded, problem };
}

function Waiting({ problem }: { problem: string | null }) {
  if (problem) return <Message tone="danger">{problem}</Message>;
  return (
    <SectionCard>
      <p className={flow.text} role="status">
        Opening your paper…
      </p>
    </SectionCard>
  );
}

function correspondingEmail(paper: Paper): string | null {
  return paper.authorships?.find((author) => author.isCorresponding)?.email ?? null;
}

/** What an author sees straight after submitting: the number, and what happens next. */
export function Submitted({ conferenceId, paperId }: { conferenceId: string; paperId: string }) {
  const { loaded, problem } = usePaper(conferenceId, paperId);
  if (!loaded) return <Waiting problem={problem} />;
  const { paper, conferenceName, timeZone, closes } = loaded;
  const email = correspondingEmail(paper);

  return (
    <SectionCard>
      <div className={flow.spread}>
        <div className={flow.grow}>
          <p className={flow.kicker}>
            Submitted{paper.submittedAt ? ` · ${formatDay(paper.submittedAt, timeZone)}` : ''}
          </p>
          <h1 className={flow.title}>Your paper is in</h1>
          <p className={flow.text}>{paper.title}</p>
        </div>
        <Illustration name="paperSubmitted" />
      </div>
      {paper.submissionNumber ? (
        <dl className={flow.facts}>
          <div className={flow.fact}>
            <dt>Your submission number</dt>
            <dd className={flow.number}>{paper.submissionNumber}</dd>
          </div>
        </dl>
      ) : null}
      <div className={flow.stack}>
        <span className={flow.strong}>What happens next</span>
        <ul className={flow.list}>
          {email ? <li>We emailed a confirmation to {email}.</li> : null}
          <li>
            {closes
              ? `Reviewers read it after submissions to ${conferenceName} close on ${closes}.`
              : `Reviewers read it after submissions to ${conferenceName} close.`}
          </li>
          <li>You hear the decision by email and on the paper&apos;s page.</li>
        </ul>
      </div>
      <div className={flow.row}>
        <ButtonLink kind="main" href={`/c/${conferenceId}/papers/${paperId}`}>
          Go to the paper&apos;s page
        </ButtonLink>
        <ButtonLink href={`/c/${conferenceId}/submit`}>Submit another</ButtonLink>
      </div>
    </SectionCard>
  );
}

const STATUS: Record<Paper['status'], { label: string; tone: BadgeTone }> = {
  DRAFT: { label: 'Draft', tone: 'neutral' },
  SUBMITTED: { label: 'Submitted', tone: 'action' },
  UNDER_REVIEW: { label: 'In review', tone: 'action' },
  DECISION_MADE: { label: 'Decision made', tone: 'good' },
  CAMERA_READY: { label: 'Final version', tone: 'good' },
  WITHDRAWN: { label: 'Withdrawn', tone: 'late' },
  WITHDRAWN_NONPAYMENT: { label: 'Withdrawn', tone: 'late' },
};

/**
 * The paper page, as an author sees it after submitting: where the paper is,
 * the one next step, and the submission. The sections that come later in a
 * paper's life (reviews, decision, revision, registration) arrive in Phase 4.
 */
export function PaperView({ conferenceId, paperId }: { conferenceId: string; paperId: string }) {
  const { loaded, problem } = usePaper(conferenceId, paperId);
  const [opening, setOpening] = useState(false);
  const [openProblem, setOpenProblem] = useState<string | null>(null);
  if (!loaded) return <Waiting problem={problem} />;
  const { paper, conferenceName, timeZone, closes } = loaded;
  const status = STATUS[paper.status];
  const pdf = pdfState(paper);
  const authors = [...(paper.authorships ?? [])].sort((a, b) => a.order - b.order);
  const inReview = paper.status === 'UNDER_REVIEW';
  const waiting = paper.status === 'SUBMITTED' || inReview;

  const openPdf = async () => {
    const version = paper.currentVersion ?? paper.latestVersion;
    if (!version || opening) return;
    setOpening(true);
    setOpenProblem(null);
    try {
      const link = expectStatus(
        await api.submission.downloadVersion({
          params: { conferenceId, paperId, versionId: version.id },
          query: { disposition: 'inline' },
        }),
        200,
        "We couldn't open the PDF.",
      );
      window.open(link.downloadUrl, '_blank', 'noopener');
    } catch (error) {
      setOpenProblem(problemText(error, "We couldn't open the PDF."));
    } finally {
      setOpening(false);
    }
  };

  return (
    <>
      <PageHeader title={paper.title} lead={authors.map((author) => author.fullName).join(', ')}>
        <div className={flow.row}>
          {paper.submissionNumber ? <Badge>{paper.submissionNumber}</Badge> : null}
          <Badge tone={status.tone}>{status.label}</Badge>
        </div>
      </PageHeader>

      <ol className={flow.steps} aria-label="Where this paper is">
        <li className={`${flow.step} ${flow.stepDone}`}>
          <span className={flow.strong}>Submitted</span>
          <span>{formatDay(paper.submittedAt ?? null, timeZone) ?? 'Done'}</span>
        </li>
        <li className={`${flow.step} ${waiting ? flow.stepNow : flow.stepDone}`}>
          <span className={flow.strong}>In review</span>
          <span>
            {inReview
              ? 'Under way'
              : waiting && closes
                ? `After ${closes}`
                : waiting
                  ? 'Next'
                  : 'Done'}
          </span>
        </li>
        <li className={flow.step}>
          <span className={flow.strong}>Decision</span>
          <span>By email, and here</span>
        </li>
      </ol>

      {waiting ? (
        <SectionCard title="Nothing for you to do right now">
          <p className={flow.text}>
            {closes && !inReview
              ? `Reviewers read your paper after submissions to ${conferenceName} close on ${closes}. We will email you when there is a decision.`
              : `Your paper is with the reviewers of ${conferenceName}. We will email you when there is a decision.`}
          </p>
        </SectionCard>
      ) : null}

      <SectionCard title="The submission">
        <p className={flow.text}>{paper.abstract}</p>
        {paper.keywords.length > 0 ? (
          <p className={flow.small}>Keywords: {paper.keywords.join(', ')}</p>
        ) : null}
        {pdf.kind === 'ready' ? (
          <div className={flow.row}>
            <Button busy={opening} onClick={() => void openPdf()}>
              Open the PDF
            </Button>
            <span className={flow.small}>
              {pdf.filename} · {megabytes(pdf.sizeBytes)}
            </span>
          </div>
        ) : null}
        {openProblem ? <Message tone="danger">{openProblem}</Message> : null}
      </SectionCard>

      <div className={flow.row}>
        <ButtonLink kind="quiet" href={`/c/${conferenceId}/submit`}>
          Submit another paper
        </ButtonLink>
      </div>
    </>
  );
}
