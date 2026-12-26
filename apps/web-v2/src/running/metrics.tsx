import type { ConferenceReviewFigures as Figures } from '@openconferences/schemas';
import Link from 'next/link';
import { useState } from 'react';
import { TextField, Stat } from '@/components';
import { Glyph } from '@/components/glyph';
import { percent } from '@/lib/overview-charts';
import x from './exceptions.module.css';
import s from './dashboard.module.css';

const colours = [
  'var(--plot-orange)',
  'var(--plot-blue)',
  'var(--plot-gold)',
  'var(--plot-teal)',
  'var(--plot-green)',
];
const stages = [
  ['SUBMITTED', 'Submitted'],
  ['UNDER_REVIEW', 'In review'],
  ['DECISION_MADE', 'Decided'],
  ['CAMERA_READY', 'Final version'],
] as const;
type Item = { label: string; count: number; colour: string };

function Breakdown({ parts, label }: { parts: Item[]; label: string }) {
  const [active, setActive] = useState<number | null>(null);
  const total = parts.reduce((sum, p) => sum + p.count, 0);
  return (
    <div className={s.breakdown}>
      <div
        role="img"
        aria-label={label + '. ' + parts.map((p) => p.label + ' ' + p.count).join(', ')}
        className={s.strip}
      >
        {parts.map((p, i) =>
          p.count > 0 ? (
            <i
              key={p.label}
              style={{
                flexGrow: p.count,
                background: p.colour,
                opacity: active === null || active === i ? 1 : 0.32,
              }}
              onPointerEnter={() => setActive(i)}
              onPointerLeave={() => setActive(null)}
            />
          ) : null,
        )}
      </div>
      <div className={s.legend}>
        {parts.map((p, i) => (
          <button
            key={p.label}
            type="button"
            aria-label={p.label + ', ' + p.count + ', ' + percent(p.count, total)}
            aria-pressed={active === i}
            onClick={() => setActive(active === i ? null : i)}
          >
            <i style={{ background: p.colour }} />
            {p.label}
            <strong>{active === i ? percent(p.count, total) : p.count}</strong>
          </button>
        ))}
      </div>
    </div>
  );
}

export function Snapshot({ figures }: { figures: Figures }) {
  const { submissions, reviews } = figures;
  const parts: Item[] = stages.map(([key, label], i) => ({
    label,
    count: submissions.byStatus.find((p) => p.status === key)?.count ?? 0,
    colour: colours[i]!,
  }));
  const other = submissions.total - parts.reduce((sum, item) => sum + item.count, 0);
  if (other > 0) parts.push({ label: 'Other', count: other, colour: colours[4]! });
  return (
    <div className={s.snapshot}>
      <div>
        <Stat
          value={submissions.total}
          label="Papers submitted"
          note={`Excludes ${submissions.excluded.draft} draft${submissions.excluded.draft === 1 ? '' : 's'} and ${submissions.excluded.withdrawn} withdrawal${submissions.excluded.withdrawn === 1 ? '' : 's'}`}
        />
      </div>
      <Breakdown parts={parts} label="Papers by status" />
      <div>
        <Stat
          value={percent(reviews.submitted, reviews.assigned)}
          label="Review completion"
          note={reviews.submitted + ' of ' + reviews.assigned + ' reviews in'}
        />
        <div className={s.track}>
          <i
            style={{
              width: reviews.assigned ? percent(reviews.submitted, reviews.assigned) : '0%',
            }}
          />
        </div>
      </div>
    </div>
  );
}

export function Ring({ value, total, label }: { value: number; total: number; label: string }) {
  const ratio = total ? (100 * value) / total : 0;
  return (
    <div className={s.ring} role="img" aria-label={label + ' ' + value + ' of ' + total}>
      <svg viewBox="0 0 100 100" aria-hidden="true">
        <circle cx="50" cy="50" r="44" />
        <circle
          cx="50"
          cy="50"
          r="44"
          pathLength="100"
          strokeDasharray="100"
          strokeDashoffset={100 - ratio}
        />
      </svg>
      <strong>{percent(value, total)}</strong>
    </div>
  );
}

export function ProgressCard({
  figures,
  base,
  kind,
}: {
  figures: Figures;
  base: string;
  kind: 'reviews' | 'decisions';
}) {
  const { reviews, decisions, submissions } = figures;
  const review = kind === 'reviews';
  const amount = review ? reviews.submitted : decisions.total;
  const total = review ? reviews.assigned : submissions.total;
  const count = (key: string) => decisions.byOutcome.find((o) => o.outcome === key)?.count ?? 0;
  const parts = review
    ? [
        { label: 'Submitted', count: reviews.submitted, colour: colours[4]! },
        { label: 'Draft', count: reviews.draft, colour: colours[2]! },
        { label: 'Not started', count: reviews.notStarted, colour: colours[1]! },
        ...(reviews.closedIncomplete
          ? [{ label: 'Unfinished', count: reviews.closedIncomplete, colour: colours[0]! }]
          : []),
        ...(reviews.inconsistent
          ? [{ label: 'Check status', count: reviews.inconsistent, colour: colours[3]! }]
          : []),
      ]
    : [
        { label: 'Accepted', count: count('ACCEPT'), colour: colours[4]! },
        { label: 'Rejected', count: count('REJECT'), colour: colours[0]! },
        { label: 'Minor revision', count: count('MINOR_REVISION'), colour: colours[3]! },
        { label: 'Major revision', count: count('MAJOR_REVISION'), colour: colours[2]! },
      ];
  const rest =
    (review ? reviews.assigned : decisions.total) -
    parts.reduce((sum, item) => sum + item.count, 0);
  if (rest > 0) parts.push({ label: 'Other', count: rest, colour: colours[1]! });
  const title = review ? 'Reviews' : 'Decisions';
  return (
    <section className={s.card}>
      <div className={s.between}>
        <h2>{title}</h2>
        <Link href={base + '/' + kind} aria-label={'Open ' + title}>
          <Glyph name="Arrow" />
        </Link>
      </div>
      <div className={s.metric}>
        <Ring value={amount} total={total} label={title} />
        <div>
          <Stat label={review ? 'Reviews in' : 'Papers decided'} value={amount + ' of ' + total} />
          {review ? (
            <Link href={base + '/reviews?queue=OVERDUE'}>{reviews.overdue} overdue</Link>
          ) : (
            <p>
              {amount
                ? Math.round(decisions.acceptRate * 100) + '% of decisions are acceptances'
                : 'No decisions yet'}
            </p>
          )}
        </div>
      </div>
      <Breakdown
        parts={parts}
        label={review ? 'Reviews by how far they are' : 'Decisions by outcome'}
      />
    </section>
  );
}

export function Ranking({
  title,
  items,
  unit = 'papers',
  format = String,
}: {
  title: string;
  items: { name: string; count: number }[];
  unit?: string;
  format?: (n: number) => string;
}) {
  const [more, setMore] = useState(false);
  const [search, setSearch] = useState('');
  const filtered = more
    ? items.filter((item) => item.name.toLowerCase().includes(search.trim().toLowerCase()))
    : items.slice(0, 5);
  const max = Math.max(1, ...items.map((i) => Math.abs(i.count)));
  return (
    <section className={s.card}>
      <div className={s.between}>
        <h2>{title}</h2>
        {items.length > 5 ? (
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setMore(!more);
            }}
            aria-expanded={more}
          >
            {more ? 'Show less' : 'Show all'}
          </button>
        ) : null}
      </div>
      {!items.length ? (
        <p>No data yet.</p>
      ) : (
        <>
          {items.length > 5 ? (
            <small className={x.caption} role="status">
              {filtered.length} of {items.length} entries
            </small>
          ) : null}
          {more ? (
            <TextField
              type="search"
              label={'Search ' + title.toLowerCase()}
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          ) : null}
          {!filtered.length ? <p>No matches. Try another name.</p> : null}
          <ul className={s.ranks + ' ' + x.rank}>
            {filtered.map(({ name, count }, i) => (
              <li key={i}>
                <div className={s.between}>
                  <span>{name}</span>
                  <strong>
                    {format(count)} {unit === 'papers' && count === 1 ? 'paper' : unit}
                  </strong>
                </div>
                <div className={s.track}>
                  <i
                    style={{
                      width: (Math.abs(count) * 100) / max + '%',
                      background: count < 0 ? 'var(--danger-text)' : colours[(i + 3) % 5],
                    }}
                  />
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
