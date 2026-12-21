'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import ui from './participant.module.css';
import { ButtonLink, Illustration, Message, SectionCard, Loading } from '@/components';
import { api, expectStatus, problemText } from '@/lib/browser-api';
import type { Paper } from '@/lib/submission';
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
  return <Loading label="Opening your paper" shape="page" />;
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
    <div className={ui.receipt}>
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
    </div>
  );
}
