'use client';

import { LoadFailure } from '@/components/load-failure';
import { useEffect, useState } from 'react';
import {
  Badge,
  Button,
  ButtonLink,
  DataList,
  EmptyState,
  Message,
  QueueChips,
  SidePanel,
  type Column,
} from '@/components';
import { api, expectStatus, PAGE_SIZE, problemText } from '@/lib/browser-api';
import { loadTracks } from '@/lib/tracks';
import type { Paper } from '@/lib/submission';
import { formatDay } from '@/lib/submit-link';
import { useLoad } from '@/lib/use-load';
import { STATUS } from '@/papers/paper-page';
import { RUNS_REVIEWS, type Role } from '@/shell/nav';
import { useConference, type Conference } from '@/shell/conference-shell';
import { Glyph } from '@/components/glyph';
import { AuthorContacts } from '@/papers/author-contacts';
import flow from '@/flow/flow.module.css';
import { SummaryCards, ListSearch } from './work-list';
import work from './work-list.module.css';
import styles from './submissions.module.css';

type Queue = 'all' | 'waiting' | 'review' | 'decided' | 'withdrawn';

const QUEUES: Record<Queue, { label: string; has: (paper: Paper) => boolean }> = {
  all: { label: 'All', has: () => true },
  waiting: { label: 'Not in review yet', has: (paper) => paper.status === 'SUBMITTED' },
  review: { label: 'In review', has: (paper) => paper.status === 'UNDER_REVIEW' },
  decided: {
    label: 'Decided',
    has: (paper) => paper.status === 'DECISION_MADE' || paper.status === 'CAMERA_READY',
  },
  withdrawn: {
    label: 'Withdrawn',
    has: (paper) => paper.status === 'WITHDRAWN' || paper.status === 'WITHDRAWN_NONPAYMENT',
  },
};

/** Submissions: every paper sent to the conference, for the people who run reviews. */
export function Submissions() {
  const conference = useConference();
  const multipleTracks =
    conference.modules.multipleTracks &&
    conference.myRoles.some((role) => RUNS_REVIEWS.includes(role as Role));
  return (
    <SubmissionList
      conference={conference}
      key={conference.id + ':' + multipleTracks}
      multipleTracks={multipleTracks}
    />
  );
}

function SubmissionList({
  conference,
  multipleTracks,
}: {
  conference: Conference;
  multipleTracks: boolean;
}) {
  const timeZone = conference.timeZone ?? null;
  const [trackId, setTrackId] = useState('');
  const tracks = useLoad(
    async () => (multipleTracks ? loadTracks(conference.id) : []),
    [conference.id, multipleTracks],
    "We couldn't load the tracks.",
  );
  const trackNames = new Map(tracks.data?.map((track) => [track.id, track.name]));
  const trackName = (paper: Paper) =>
    tracks.state === 'ready'
      ? (trackNames.get(paper.trackId) ?? 'Previous track removed')
      : tracks.state === 'loading'
        ? 'Loading…'
        : 'Unavailable';
  const [queue, setQueue] = useState<Queue>('all');
  const [typed, setTyped] = useState('');
  const [search, setSearch] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  // What is typed is searched for a moment after the typing stops.
  useEffect(() => {
    const timer = setTimeout(() => setSearch(typed.trim()), 300);
    return () => clearTimeout(timer);
  }, [typed]);

  const loaded = useLoad(
    async () => {
      const all: Paper[] = [];
      let cursor: string | undefined;
      for (let page = 0; page < 50; page += 1) {
        const listed = expectStatus(
          await api.submission.listPapers({
            params: { conferenceId: conference.id },
            query: {
              mine: false,
              ...(trackId ? { trackId } : {}),
              limit: PAGE_SIZE,
              ...(search ? { q: search } : {}),
              ...(cursor ? { cursor } : {}),
            },
          }),
          200,
          "We couldn't load the submissions.",
        );
        all.push(...listed.data);
        if (!listed.nextCursor) break;
        cursor = listed.nextCursor;
      }
      // Drafts belong to their authors until they are submitted.
      return { trackId, papers: all.filter((paper) => paper.status !== 'DRAFT') };
    },
    [conference.id, search, trackId],
    { remember: 'submissions' },
  );

  // Never show the previous track's counts or rows under the new selection.
  const result = loaded.data?.trackId === trackId ? loaded.data : null;
  const all = result?.papers ?? [];
  const rows = all.filter(QUEUES[queue].has);
  const open = all.find((paper) => paper.id === openId) ?? null;

  const openPdf = async (paper: Paper) => {
    const version = paper.currentVersion ?? paper.latestVersion;
    if (!version || opening) return;
    setOpening(true);
    setProblem(null);
    try {
      const link = expectStatus(
        await api.submission.downloadVersion({
          params: { conferenceId: conference.id, paperId: paper.id, versionId: version.id },
          query: { disposition: 'inline' },
        }),
        200,
        "We couldn't open the PDF.",
      );
      window.open(link.downloadUrl, '_blank', 'noopener');
    } catch (error) {
      setProblem(problemText(error, "We couldn't open the PDF."));
    }
    setOpening(false);
  };

  const authorsOf = (paper: Paper) =>
    [...(paper.authorships ?? [])].sort((a, b) => a.order - b.order);

  const queues = (Object.keys(QUEUES) as Queue[]).map((key) => ({
    key,
    label: QUEUES[key].label,
    count: all.filter(QUEUES[key].has).length,
  }));
  const summaries = [
    { key: 'waiting', icon: 'Clock' },
    { key: 'review', icon: 'Reviews' },
    { key: 'decided', icon: 'Decisions' },
    { key: 'withdrawn', icon: 'Close' },
  ] as const;
  const columns: Column<Paper>[] = [
    {
      key: 'paper',
      heading: 'Paper',
      cell: (paper) => (
        <span className={styles.cell}>
          <strong>{paper.title}</strong>
          <small>{paper.submissionNumber ?? 'No number'}</small>
        </span>
      ),
    },
    {
      key: 'authors',
      heading: 'Authors',
      cell: (paper) => {
        const authors = authorsOf(paper);
        const first = authors[0];
        return first ? (
          <span className={styles.person}>
            <i aria-hidden="true">
              {first.fullName
                .split(/\s+/)
                .slice(0, 2)
                .map((word) => word[0])
                .join('')}
            </i>
            <span>
              {first.fullName}
              {authors.length > 1 ? <small> +{authors.length - 1} more</small> : null}
            </span>
          </span>
        ) : (
          '—'
        );
      },
    },
    ...(multipleTracks
      ? [
          {
            key: 'track',
            heading: 'Track',
            cell: (paper: Paper) => <span className={styles.trackName}>{trackName(paper)}</span>,
          },
        ]
      : []),
    {
      key: 'when',
      heading: 'Submitted',
      cell: (paper) => formatDay(paper.submittedAt ?? null, timeZone) ?? '—',
    },
    {
      key: 'status',
      heading: 'Status',
      cell: (paper) => (
        <span data-state={paper.status}>
          <Badge tone={STATUS[paper.status].tone}>{STATUS[paper.status].label}</Badge>
        </span>
      ),
    },
    {
      key: 'details',
      heading: '',
      cell: () => (
        <span className={styles.view} aria-hidden="true">
          View <Glyph name="Arrow" size={15} />
        </span>
      ),
    },
  ];
  return (
    <div className={styles.page} data-paper-open={!!open}>
      <header className={styles.heading}>
        <div>
          <h1>Submissions</h1>
          <p>Find a paper, check its status or read the manuscript.</p>
        </div>
        <ButtonLink kind="main" href={`/c/${conference.id}/reviews`}>
          <Glyph name="Reviews" />
          Manage reviews
        </ButtonLink>
      </header>
      <div className={styles.tabs}>
        <span>
          {trackId ? 'Filtered submissions' : 'All submissions'} <b>{result ? all.length : '…'}</b>
        </span>
        <ButtonLink kind="quiet" href={`/c/${conference.id}/decisions`}>
          Decisions
        </ButtonLink>
      </div>
      <SummaryCards
        loading={!result}
        cards={summaries.map(({ key, icon }) => {
          const count = queues.find((item) => item.key === key)!.count;
          return {
            icon,
            count,
            label: key === 'waiting' ? 'Waiting' : QUEUES[key].label,
            active: queue === key,
            select: () => setQueue(queue === key ? 'all' : key),
            detail: all.length
              ? Math.round((100 * count) / all.length) +
                '% of ' +
                (search || trackId ? 'matches' : 'papers')
              : '—',
          };
        })}
      />
      <div className={work.filters}>
        <QueueChips
          label="Show"
          options={(Object.keys(QUEUES) as Queue[]).map((key) => ({
            key,
            label: QUEUES[key].label,
            count: all.filter(QUEUES[key].has).length,
          }))}
          current={queue}
          onChange={(next) => {
            setQueue(next);
            setOpenId(null);
          }}
        />
        <div className={styles.tools} data-tracks={multipleTracks}>
          {multipleTracks && (
            <select
              aria-label="Filter by track"
              className={styles.trackFilter}
              data-active={!!trackId}
              value={trackId}
              disabled={!tracks.data}
              onChange={(event) => {
                setTrackId(event.target.value);
                setOpenId(null);
              }}
            >
              <option value="">
                {tracks.state === 'loading'
                  ? 'Loading tracks…'
                  : tracks.problem
                    ? 'Tracks unavailable'
                    : 'All tracks'}
              </option>
              {tracks.data?.map((track) => (
                <option key={track.id} value={track.id}>
                  {track.name}
                </option>
              ))}
            </select>
          )}
          <ListSearch
            label="Search by title, number or author"
            placeholder={
              multipleTracks ? 'Title, number or author' : 'Title, paper number or author'
            }
            value={typed}
            onChange={setTyped}
          />
        </div>
      </div>
      {multipleTracks && tracks.problem && (
        <Message tone="danger">
          {tracks.problem} <Button onClick={tracks.reload}>Retry loading tracks</Button>
        </Message>
      )}
      {loaded.state === 'failed' ? <LoadFailure {...loaded} /> : null}

      {loaded.state !== 'failed' ? (
        <>
          <div className={styles.list} data-tracks={multipleTracks}>
            <DataList
              caption="Submissions"
              columns={columns}
              rows={rows}
              rowKey={(paper) => paper.id}
              selectedKey={openId}
              onSelect={(paper) => {
                setProblem(null);
                setOpenId(paper.id);
              }}
              loading={!result}
              empty={
                trackId ? (
                  <EmptyState
                    illustration="noResults"
                    title="No matching submissions"
                    text="Try another track or clear the track filter."
                  >
                    <Button onClick={() => setTrackId('')}>Show all tracks</Button>
                  </EmptyState>
                ) : search ? (
                  <EmptyState
                    illustration="noResults"
                    title="No papers match"
                    text="Try part of the title, the paper's number, or an author's name."
                  >
                    <Button
                      onClick={() => {
                        setSearch('');
                        setTyped('');
                        setOpenId(null);
                      }}
                    >
                      Clear search
                    </Button>
                  </EmptyState>
                ) : all.length === 0 ? (
                  <EmptyState
                    illustration="noPapers"
                    title="No submissions yet"
                    text="Papers appear here as authors submit them."
                  />
                ) : (
                  <EmptyState
                    illustration="noResults"
                    title="Nothing in this queue"
                    text="No paper is in this state right now."
                  >
                    <Button
                      onClick={() => {
                        setQueue('all');
                        setOpenId(null);
                      }}
                    >
                      Show all submissions
                    </Button>
                  </EmptyState>
                )
              }
            />
          </div>
          {open ? (
            <SidePanel
              kicker={open.submissionNumber ?? undefined}
              title={open.title}
              onClose={() => setOpenId(null)}
              footer={
                <>
                  <Button
                    kind="second"
                    busy={opening}
                    disabled={!(open.currentVersion ?? open.latestVersion)}
                    onClick={() => void openPdf(open)}
                  >
                    <Glyph name="Submissions" />
                    Open the PDF
                  </Button>
                  <ButtonLink kind="main" href={`/c/${conference.id}/papers/${open.id}`}>
                    Open the paper page <Glyph name="Arrow" />
                  </ButtonLink>
                </>
              }
            >
              <div className={flow.stack}>
                {problem ? <Message tone="danger">{problem}</Message> : null}
                <div className={styles.metadata}>
                  <span>Status</span>
                  <Badge tone={STATUS[open.status].tone}>{STATUS[open.status].label}</Badge>
                  {multipleTracks && (
                    <>
                      <span>Track</span>
                      <strong>{trackName(open)}</strong>
                    </>
                  )}
                  <span>Submitted</span>
                  <strong>{formatDay(open.submittedAt ?? null, timeZone) ?? '—'}</strong>
                </div>
                <section>
                  <h3>Authors</h3>
                  <AuthorContacts authors={authorsOf(open)} />
                </section>
                <section>
                  <h3>Abstract</h3>
                  <p className={styles.prose}>{open.abstract}</p>
                </section>
                {open.keywords.length > 0 ? (
                  <section>
                    <h3>Keywords</h3>
                    <div className={styles.keywords}>
                      {open.keywords.map((word, i) => (
                        <span key={i}>{word}</span>
                      ))}
                    </div>
                  </section>
                ) : null}
              </div>
            </SidePanel>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
