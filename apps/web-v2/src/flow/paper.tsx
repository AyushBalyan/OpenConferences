'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Button, ButtonLink, Message, Loading } from '@/components';
import { Glyph } from '@/components/glyph';
import { ProcessIllustration } from '@/design/process-illustration';
import { api, expectStatus } from '@/lib/browser-api';
import { isWithdrawn } from '@/lib/paper-stage';
import { formatDeadline } from '@/lib/submit-link';
import { useLoad } from '@/lib/use-load';
import { useConference } from '@/shell/conference-shell';
import s from './receipt.module.css';

function ReceiptNumber({ number }: { number: string }) {
  const [state, setState] = useState<'idle' | 'copied' | 'manual'>('idle');
  useEffect(() => {
    if (state !== 'copied') return;
    const timer = setTimeout(() => setState('idle'), 3000);
    return () => clearTimeout(timer);
  }, [state]);
  return (
    <div className={s.number}>
      <div>
        <span>Your submission number</span>
        <strong>{number}</strong>
      </div>
      <Button
        kind="second"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(number);
            setState('copied');
          } catch {
            setState('manual');
          }
        }}
      >
        <Glyph name={state === 'copied' ? 'Decisions' : 'Submissions'} />
        <span aria-live="polite">{state === 'copied' ? 'Copied' : 'Copy number'}</span>
      </Button>
      {state === 'manual' && <span role="status">Select the number to copy it manually.</span>}
    </div>
  );
}

export function Submitted({ conferenceId, paperId }: { conferenceId: string; paperId: string }) {
  const router = useRouter();
  const conference = useConference();
  const loaded = useLoad(
    async () =>
      expectStatus(
        await api.submission.getPaper({ params: { conferenceId, paperId } }),
        200,
        "We couldn't open this receipt.",
      ),
    [conferenceId, paperId],
  );
  const paper = loaded.data;
  const home = `/c/${conferenceId}`;
  const papers = home + '/papers';
  useEffect(() => {
    if (paper?.status === 'DRAFT') router.replace(home + '/submit?paper=' + paper.id);
  }, [paper, home, router]);
  if (loaded.state === 'failed')
    return (
      <Message tone="danger">
        {loaded.problem} <Button onClick={loaded.reload}>Try again</Button>
      </Message>
    );
  if (!paper || paper.status === 'DRAFT')
    return <Loading label="Opening your receipt" shape="page" />;
  const email = paper.authorships?.find((a) => a.isCorresponding)?.email;
  const zone = conference.timeZone ?? null;
  const closes = formatDeadline(conference.cfpClosesAt ?? null, zone);
  const withdrawn = isWithdrawn(paper);
  const fresh = paper.status === 'SUBMITTED';
  const base = papers + '/' + paper.id;
  const open =
    conference.status === 'CFP_OPEN' &&
    (!conference.cfpClosesAt || Date.parse(conference.cfpClosesAt) > Date.now());
  return (
    <article className={s.receipt}>
      <header>
        <div>
          <span className={s.label}>
            <Glyph name={withdrawn ? 'Clock' : 'Decisions'} /> Submission receipt
          </span>
          <h1>
            {withdrawn
              ? 'This paper was withdrawn'
              : fresh
                ? 'Your paper is in'
                : 'Submission received'}
          </h1>
          <p>{conference.name}</p>
        </div>
        <div className={s.art}>
          <ProcessIllustration stage="submission" />
        </div>
      </header>
      <div className={s.body}>
        <div>
          <h2>{paper.title}</h2>
          {paper.submittedAt && (
            <p>
              Submitted{' '}
              <time dateTime={paper.submittedAt}>{formatDeadline(paper.submittedAt, zone)}</time>
            </p>
          )}
        </div>
        {paper.submissionNumber && <ReceiptNumber number={paper.submissionNumber} />}
        <div className={s.follow}>
          <h2>What happens next</h2>
          {fresh && email && (
            <p>
              <Glyph name="Messages" />
              We emailed a confirmation to {email}.
            </p>
          )}
          <p>
            <Glyph name={withdrawn ? 'Clock' : 'Reviews'} />
            {withdrawn
              ? 'Contact the organisers if you have questions about this withdrawal.'
              : fresh && open && closes
                ? `Review begins after submissions close on ${closes}.`
                : 'Open the paper to check its progress, deadlines and any action you need to take.'}
          </p>
          {!withdrawn && (
            <p>
              <Glyph name="Decisions" />
              <span>
                Find released reviews in <Link href={home + '/updates'}>Updates</Link> and the
                decision on your paper’s page.
              </span>
            </p>
          )}
        </div>
        <div className={s.actions}>
          <ButtonLink kind="main" href={base}>
            Go to the paper&apos;s page <Glyph name="Arrow" />
          </ButtonLink>
          <ButtonLink href={papers}>My papers</ButtonLink>
          {open && (
            <ButtonLink kind="quiet" href={home + '/submit'}>
              Submit another
            </ButtonLink>
          )}
        </div>
      </div>
    </article>
  );
}
