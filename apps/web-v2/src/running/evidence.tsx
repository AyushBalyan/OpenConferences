'use client';

import { useState } from 'react';
import { Badge, Button, Choice, Message, Modal, Loading } from '@/components';
import { ApiProblem, api, expectStatus, problemText } from '@/lib/browser-api';
import { recommendationCounts, recommendationLabel, type PaperReview } from '@/lib/decisions';
import { formatDay } from '@/lib/submit-link';
import { useLoad } from '@/lib/use-load';
import x from './exceptions.module.css';
import flow from '@/flow/flow.module.css';
import styles from './running.module.css';

/** What the workspace knows about sharing one cycle's reviews; null when it could not be read. */
export interface ShareState {
  cycleVersion: number | null;
  canShare: boolean;
}

async function everyReview(conferenceId: string, paperId: string, roundId: string) {
  const reviews: PaperReview[] = [];
  let cursor: string | undefined;
  do {
    const page = expectStatus(
      await api.review.listPaperReviews({
        params: { conferenceId, paperId },
        query: { roundId, ...(cursor ? { cursor } : {}) },
      }),
      200,
      "We couldn't load the reviews.",
    );
    reviews.push(...page.data);
    cursor = page.nextCursor ?? undefined;
  } while (cursor);
  return reviews;
}

function isShared(review: PaperReview): boolean {
  return review.visibility !== 'HIDDEN';
}
function canBeShared(review: PaperReview): boolean {
  return Boolean(review.submittedAt) && !isShared(review);
}

/** In a sentence, whether the authors can read the reviews of this cycle. */
export function shareSentence(reviews: ReadonlyArray<PaperReview>): string {
  const submitted = reviews.filter((review) => review.submittedAt);
  if (submitted.length === 0) return 'No review is in yet, so there is nothing to share.';
  const waiting = submitted.filter(canBeShared).length;
  if (waiting === 0) return 'The authors can read every review that is in.';
  return waiting === submitted.length
    ? 'The authors cannot read the reviews yet.'
    : `The authors cannot read ${waiting} of the ${submitted.length} reviews that are in.`;
}

/**
 * Everything the committee reads before deciding on a paper: what the
 * reviewers recommend, each review, the authors' revision note and their
 * response. Sharing the reviews with the authors is done from here too.
 */
export function Evidence({
  conferenceId,
  paperId,
  cycleId,
  share,
  timeZone,
  onShared,
}: {
  conferenceId: string;
  paperId: string;
  cycleId: string;
  share: ShareState | null;
  timeZone: string | null;
  onShared: (text: string) => void;
}) {
  const [sharing, setSharing] = useState(false);
  const [ticked, setTicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const loaded = useLoad(async () => {
    const [reviews, response, paper] = await Promise.all([
      everyReview(conferenceId, paperId, cycleId),
      api.review
        .getRebuttal({ params: { conferenceId, paperId }, query: { roundId: cycleId } })
        .then((answer) => (answer.status === 200 ? answer.body.body : null))
        .catch(() => null),
      api.submission
        .getPaper({ params: { conferenceId, paperId } })
        .then((answer) => (answer.status === 200 ? answer.body : null))
        .catch(() => null),
    ]);
    return { reviews, response, note: paper?.revisionVersion?.note ?? null };
  }, [conferenceId, paperId, cycleId]);

  if (loaded.state === 'loading') {
    return <Loading label="Loading the reviews" shape="lines" count={5} />;
  }
  if (loaded.state === 'failed') {
    return (
      <Message tone="danger">
        {loaded.problem} Read the reviews before you decide.{' '}
        <Button kind="quiet" onClick={loaded.reload}>
          Try again
        </Button>
      </Message>
    );
  }

  const { reviews, response, note } = loaded.data;
  const submitted = reviews.filter((review) => review.submittedAt);
  const waiting = reviews.filter(canBeShared);
  const counts = recommendationCounts(reviews);

  const start = () => {
    setTicked(new Set(waiting.map((review) => review.id)));
    setProblem(null);
    setSharing(true);
  };

  const confirm = async () => {
    if (busy || !share || share.cycleVersion === null || ticked.size === 0) return;
    setProblem(null);
    setBusy(true);
    try {
      const answer = expectStatus(
        await api.review.releaseReviews({
          params: { conferenceId, paperId, cycleId },
          body: { version: share.cycleVersion, reviewIds: [...ticked] },
        }),
        200,
        "We couldn't share the reviews. Reload and try again.",
      );
      setSharing(false);
      loaded.reload();
      onShared(
        `${answer.releasedCount} ${answer.releasedCount === 1 ? 'review is' : 'reviews are'} now shared with the authors.`,
      );
    } catch (error) {
      setProblem(
        error instanceof ApiProblem && error.status === 409
          ? 'Someone else changed this paper a moment ago. Close this, reload the page and try again.'
          : problemText(error, "We couldn't share the reviews. Reload and try again."),
      );
    }
    setBusy(false);
  };

  return (
    <div className={styles.sheetSection}>
      <h3 className={styles.sheetHead}>
        <span className={styles.sheetStep} aria-hidden="true">
          1
        </span>
        Read the reviews
      </h3>
      <div className={x.summary}>
        <div>
          <small>Reviews in</small>
          <strong>
            {submitted.length} of {reviews.length}
          </strong>
        </div>
        <div>
          <small>Shared with authors</small>
          <strong>{submitted.length - waiting.length}</strong>
        </div>
        <div>
          <small>Awaiting release</small>
          <strong>{waiting.length}</strong>
        </div>
      </div>
      <div className={x.strip}>
        <div>
          <small>The reviewers recommend</small>
          <strong>{counts || 'Nothing yet'}</strong>
          <small>Only submitted reviews count. The committee makes the decision.</small>
        </div>
      </div>
      <div className={styles.shareLine}>
        <p className={flow.small}>
          {share === null
            ? 'We could not check whether the authors can read the reviews.'
            : shareSentence(reviews)}
        </p>
        {share?.canShare && share.cycleVersion !== null && waiting.length > 0 ? (
          <Button kind="second" onClick={start}>
            Share reviews with the authors
          </Button>
        ) : null}
      </div>

      {reviews.map((review, index) => (
        <details key={review.id} className={styles.review}>
          <summary>
            <span className={styles.reviewTop}>
              <span className={flow.strong}>
                {review.reviewerName ?? review.reviewerEmail ?? `Reviewer ${index + 1}`}
              </span>
              <span className={styles.reviewOpen} aria-hidden="true" />
            </span>
            <span className={flow.row}>
              {review.recommendation ? (
                <Badge tone="action">{recommendationLabel(review.recommendation)}</Badge>
              ) : null}
              <Badge tone={review.submittedAt ? 'good' : 'neutral'}>
                {review.submittedAt
                  ? `Submitted ${formatDay(review.submittedAt, timeZone)}`
                  : 'Draft, not sent'}
              </Badge>
              {isShared(review) ? (
                <Badge tone="good">Shared with the authors</Badge>
              ) : (
                <Badge>Committee access only</Badge>
              )}
            </span>
            {review.commentsToAuthors ? (
              <span className={styles.reviewExcerpt}>{review.commentsToAuthors}</span>
            ) : null}
          </summary>
          <div className={styles.reviewBody}>
            {review.confidence || Object.keys(review.scores).length > 0 ? (
              <dl className={styles.scores}>
                {Object.entries(review.scores).map(([name, score]) => (
                  <div key={name}>
                    <dt>{name.charAt(0).toUpperCase() + name.slice(1)}</dt>
                    <dd>{score}</dd>
                  </div>
                ))}
                {review.confidence ? (
                  <div>
                    <dt>Confidence</dt>
                    <dd>
                      {review.confidence}
                      <span className={styles.scoreOf}> of 5</span>
                    </dd>
                  </div>
                ) : null}
              </dl>
            ) : null}
            <div className={x.feedback}>
              <h4 className={styles.reviewPartHead}>For the authors</h4>
              <p className={styles.reviewPartNote}>
                {isShared(review)
                  ? 'The authors can read this feedback.'
                  : 'The authors can read this after release.'}
              </p>
              <p className={styles.prose}>{review.commentsToAuthors || 'Nothing written.'}</p>
            </div>
            {review.commentsToChairs ? (
              <div className={x.feedback} data-private="">
                <h4 className={styles.reviewPartHead}>For the committee only</h4>
                <p className={styles.reviewPartNote}>The authors never see this.</p>
                <p className={styles.prose}>{review.commentsToChairs}</p>
              </div>
            ) : null}
          </div>
        </details>
      ))}

      {note ? (
        <div className={styles.fromAuthors}>
          <span className={flow.strong}>The authors&apos; note on their revision</span>
          <p className={styles.prose}>{note}</p>
        </div>
      ) : null}
      {response ? (
        <div className={styles.fromAuthors}>
          <span className={flow.strong}>The authors&apos; response to the reviews</span>
          <p className={styles.prose}>{response}</p>
        </div>
      ) : null}

      {sharing ? (
        <Modal
          open
          kicker="This cannot be taken back"
          title="Share the reviews with the authors?"
          onClose={() => {
            if (!busy) setSharing(false);
          }}
          actions={
            <>
              <Button kind="second" disabled={busy} onClick={() => setSharing(false)}>
                Cancel
              </Button>
              <Button
                kind="main"
                busy={busy}
                disabled={ticked.size === 0}
                onClick={() => void confirm()}
              >
                Share {ticked.size} {ticked.size === 1 ? 'review' : 'reviews'}
              </Button>
            </>
          }
        >
          <div className={x.summary}>
            <div>
              <small>Newly visible to the authors</small>
              <strong>
                {ticked.size} of {waiting.length} available reviews
              </strong>
              <small>
                The corresponding author receives a notice for each review. The decision email is
                separate.
              </small>
            </div>
          </div>
          <p className={flow.text}>
            The authors will see the comments written for them. They never see who wrote a review,
            or the comments for the committee.
          </p>
          {reviews.map((review, index) => (
            <Choice
              key={review.id}
              label={`${review.reviewerName ?? review.reviewerEmail ?? `Reviewer ${index + 1}`}${
                isShared(review) ? ' (already shared)' : review.submittedAt ? '' : ' (not in yet)'
              }`}
              disabled={busy || !canBeShared(review)}
              checked={isShared(review) || ticked.has(review.id)}
              onChange={(event) => {
                const next = new Set(ticked);
                if (event.target.checked) next.add(review.id);
                else next.delete(review.id);
                setTicked(next);
              }}
            />
          ))}
          {problem ? <Message tone="danger">{problem}</Message> : null}
        </Modal>
      ) : null}
    </div>
  );
}
